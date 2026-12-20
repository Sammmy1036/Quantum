"""Star Citizen's local game telemetry (on by default, can be turned off: Settings > Game telemetry).

The game client can serve a live stream of your ship's and your character's state on this PC, at 127.0.0.1:2942
(gRPC, about 20 frames a second). CIG publishes the schema (sc.game.telemetry.v1) in the Star Citizen SDK,
github.com/cig-oss/starcitizen-sdk; the field numbers below follow it. Quantum still treats it as a bonus: with it on,
Quantum shows more (your ship's speed, fuel, shields and warning lights, your health and oxygen, your aUEC balance,
and on 5.0 where you are by name, the quantum drive, your tracked contract); with it off or unavailable, everything
works from Game.log and /showlocation as before. It carries no coordinates, so it never replaces /showlocation.

Read-only: Quantum only listens to the stream. It never calls the API's "trigger a game action" part.

No generated code or schema file: the stream is read with a plain gRPC call that hands back the raw bytes, and the
fields Quantum uses are decoded here by their field numbers (protobuf wire format). A field the game doesn't send
(an older build, or nothing to say) just goes missing; one it adds is ignored. That is what lets one reader work
with both 4.10 and 5.0. Needs the grpcio package (requirements.txt); without it the setting says so and nothing
else changes.

Both game versions, side by side:
  4.10 LIVE  switched on by the Windows user environment variable GRPC_CLIENT_SERVER_ENABLED=true (then restart the
             RSI Launcher). No passphrase. "No reading" is sent as the largest float (altitude in space).
  5.0        switched on in the game (Options > Comms, FOIP, VR & Head Tracking > Game Telemetry) or by the line
             server.game.telemetry.enabled = 1 in USER.cfg. Every call must carry "authorization: Bearer <passphrase>".
             The passphrase is in USER.cfg (server.game.telemetry.passphrase) or in the player profile the game saves
             (USER/Client/<n>/Profiles/default/attributes.xml, GameTelemetryPassphrase), and the player can paste it
             in Settings. The port can be moved with grpc.client.server.port in USER.cfg.
             "No reading" is a field left out (altitude, quantum fuel).
Quantum sends the passphrase whenever it has one (4.10 ignores it) and none when it hasn't (4.10 needs none).
setup_game() switches on both versions' sides. The passphrase is never logged, shown or sent anywhere but the game.
"""
import os
import re
import struct
import subprocess
import threading
import time
from pathlib import Path

METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream"
DEFAULT_PORT = 2942
FPS_WINDOW = 5.0            # s over which frames per second is measured
STALE_S = 4.0               # no frame for this long: the stream has paused (menus, loading, not spawned)
PASS_MAX = 128              # the game refuses a longer passphrase
PASS_ATTR = "GameTelemetryPassphrase"
AUTH_HINT = ("The game refused the telemetry passphrase. Copy it in the game from Options > Comms, FOIP, VR & Head "
             "Tracking > Game Telemetry Passphrase, and paste it in Settings > Game telemetry > Advanced.")


# ---------------------------------------------------------------- protobuf wire format, just enough to read
def _varint(b, i):
    n = shift = 0
    while True:
        c = b[i]
        i += 1
        n |= (c & 0x7F) << shift
        if c < 0x80:
            return n, i
        shift += 7


def parse(b):
    """Raw message bytes -> {field number: [values]}. Varints as ints, fixed32 as raw 4 bytes, fixed64 as raw
    8 bytes, length-delimited as bytes (a nested message, a string or a packed list: the reader decides)."""
    out, i, n = {}, 0, len(b)
    while i < n:
        key, i = _varint(b, i)
        f, wt = key >> 3, key & 7
        if wt == 0:
            v, i = _varint(b, i)
        elif wt == 1:
            v, i = b[i:i + 8], i + 8
        elif wt == 2:
            ln, i = _varint(b, i)
            v, i = b[i:i + ln], i + ln
        elif wt == 5:
            v, i = b[i:i + 4], i + 4
        else:
            raise ValueError("unsupported wire type %d" % wt)
        out.setdefault(f, []).append(v)
    return out


def _last(m, f, default=None):
    v = m.get(f)
    return v[-1] if v else default


def _f32(m, f, default=0.0):
    v = _last(m, f)
    return struct.unpack("<f", v)[0] if isinstance(v, (bytes, bytearray)) and len(v) == 4 else default


def _int(m, f, default=0):
    v = _last(m, f)
    return v if isinstance(v, int) else default


def _i64(m, f, default=0):
    v = _int(m, f, None)
    if v is None:
        return default
    return v - (1 << 64) if v >= (1 << 63) else v


def _bool(m, f):
    return bool(_int(m, f, 0))


def _str(m, f):
    v = _last(m, f)
    return v.decode("utf-8", "replace") if isinstance(v, (bytes, bytearray)) else ""


def _msg(m, f):
    v = _last(m, f)
    return parse(v) if isinstance(v, (bytes, bytearray)) else None


def _msgs(m, f):
    return [parse(v) for v in m.get(f, []) if isinstance(v, (bytes, bytearray))]


def _floats(m, f):
    out = []
    for v in m.get(f, []):
        if isinstance(v, (bytes, bytearray)) and len(v) % 4 == 0 and len(v) != 4:
            out += list(struct.unpack("<%df" % (len(v) // 4), v))       # packed
        elif isinstance(v, (bytes, bytearray)) and len(v) == 4:
            out.append(struct.unpack("<f", v)[0])
    return out


def _gauge(m, f):
    g = _msg(m, f)
    return {"cur": round(_f32(g, 1), 2), "max": round(_f32(g, 2), 2)} if g is not None else None


def _f64(m, f, default=None):
    v = _last(m, f)
    return struct.unpack("<d", v)[0] if isinstance(v, (bytes, bytearray)) and len(v) == 8 else default


def _num(x, nd=1):
    """A float as sent, rounded. None for no reading: left out (5.0's optional fields, read with a None default) or
    the largest float (how 4.10 says it)."""
    return None if x is None or x != x or abs(x) > 1e30 else round(x, nd)


def _opt(m, f, nd=1):
    """An optional float (5.0 leaves it out when there's nothing to say; 4.10 sends the largest float): None either way."""
    return _num(_f32(m, f, None), nd)


DEPLOY = {1: "retracted", 2: "deploying", 3: "deployed", 4: "retracting"}
VTYPE = {1: "spaceship", 2: "ground", 3: "gravlev", 4: "boat"}
MODE = {1: "nav", 2: "scm", 3: "stealth"}
LOCO = {1: "on_foot", 2: "eva", 3: "seated"}
ROLE = {1: "pilot", 2: "gunner", 3: "crew"}
WARN = {1: "nominal", 2: "off", 3: "minor_flashing", 4: "minor", 5: "major_flashing", 6: "major"}
WARN_NAMES = ("PWR", "WPN", "THR", "SHLD", "COOL", "QDRV", "RADR", "PROX", "HIT", "MISL")
POWER_NAMES = ("power_plants", "engines", "weapons", "coolers", "life_support", "gravity", "sensors", "shield_generators", "shield_emitters")
HELD_KEYS = ("shields", "health", "mode", "spooled", "boost")   # sent in some frames only: kept a while (Telemetry._hold)
HOLD_S = 15
EVENTS = {1: "spawn", 2: "dead", 3: "enter_seat", 4: "leave_seat", 5: "respawn", 6: "downed"}
# 5.0 additions (absent on 4.10: the keys below are then just left out)
OPERATOR = {1: "inactive", 2: "flight", 3: "combat", 4: "turret", 5: "missile", 6: "scanning", 7: "mining",
            8: "quantum_nav", 9: "refuel", 11: "salvage"}
QT_STATE = {1: "off", 2: "idle", 3: "aligning", 4: "traveling", 5: "cooldown"}
GAME_STATE = {1: "front_end", 2: "loading", 3: "in_game"}
DOOR_OPEN, DOOR_LOCK = {1: "open", 2: "closed"}, {1: "unlocked", 2: "locked"}
# VehicleFlightSettings fields kept (Availability: enabled = can be toggled, active = in effect)
IFCS = {"esp": 2, "gravity_comp": 3, "g_safe": 4, "speed_limiter": 7, "prox_assist": 8, "stability": 10, "core": 11}


def clean_name(s):
    """'DRAK_Cutlass_Red_943238544642' -> 'DRAK_Cutlass_Red': the entity id the game appends."""
    return re.sub(r"_\d{6,}$", "", s or "")


def _avail(m):
    """Availability -> True (on) / False (off) / None (not installed on this ship)."""
    if m is None or not _bool(m, 1):
        return None
    return _bool(m, 2)


def _loc_name(m):
    return {"id": _str(m, 1), "name": _str(m, 2) or _str(m, 1)} if m is not None else None


def decode(raw):
    """One stream frame -> {header, game, vehicle, weapons, events, actor} with what Quantum uses (missing parts left
    out). Works on 4.10 and 5.0 frames alike: 5.0's extra parts are read when they're there."""
    top = parse(raw)
    out = {}
    hd = _msg(top, 1)
    if hd is not None:
        out["header"] = {"seq": _int(hd, 1), "game_ms": _i64(hd, 2, None)}
    vf = _msg(top, 3)
    vs = _msg(vf, 2) if vf is not None else None
    if vs is not None:
        v = {"name": clean_name(_str(vs, 1)), "class": clean_name(_str(vs, 2)), "maker": _str(vs, 3),
             "type": VTYPE.get(_int(vs, 4)), "lights": _bool(vs, 5)}
        dr = _msg(vs, 6)
        if dr is not None:
            v["doors"] = {"open": DOOR_OPEN.get(_int(dr, 1)), "lock": DOOR_LOCK.get(_int(dr, 2))}
        an = _msg(vs, 7)
        if an is not None:
            v["warnings"] = {n: WARN.get(_int(an, i + 1), "off") for i, n in enumerate(WARN_NAMES)}
        fl = _msg(vs, 8)
        v["flight_data"] = fl is not None and _msg(fl, 3) is not None     # speed, heading, altitude... (ships send it)
        if fl is not None:
            st, ins, se = _msg(fl, 1), _msg(fl, 3), _msg(fl, 2)
            if st is not None:
                v.update(landed=_bool(st, 1), gear=DEPLOY.get(_int(st, 2)), vtol=DEPLOY.get(_int(st, 3)))
                if 4 in st:
                    v["transform"] = DEPLOY.get(_int(st, 4))
            if ins is not None:
                bo = _msg(ins, 5)
                v.update(speed=_num(_f32(ins, 1)), h_fuel=_num(_f32(ins, 2), 3), q_fuel=_opt(ins, 3, 3), g=_gauge(ins, 4),
                         altitude=_opt(ins, 6, 0), radar_alt=_num(_f32(ins, 7), 0), vspeed=_num(_f32(ins, 8)),
                         heading=_num(_f32(ins, 10)),
                         boost={"on": _bool(bo, 1), "output": _num(_f32(bo, 2), 3), "reserve": _num(_f32(bo, 3), 3),
                                "critical": _bool(bo, 4)} if bo is not None else None)
                if 9 in ins:
                    v["air_density"] = _num(_f32(ins, 9), 4)        # kg/m3 (5.0)
            if se is not None:
                cpl, cru = _msg(se, 1), _msg(se, 5)
                v.update(coupled=_bool(cpl, 2) if cpl is not None else None, cruise=_bool(cru, 2) if cru is not None else None)
                ifcs = {k: _avail(_msg(se, f)) for k, f in IFCS.items() if f in se}
                if ifcs:
                    v["ifcs"] = ifcs
        pw = _msg(vs, 9)
        if pw is not None:
            v["power"] = {n: _bool(pw, i + 1) for i, n in enumerate(POWER_NAMES)}
        sh = _msg(vs, 10)
        if sh is not None:
            v["shields"] = {"level": _num(_f32(sh, 1), 3), "faces": [_num(x, 3) for x in _floats(sh, 2)]}
        hp = _f32(vs, 11, None)
        if hp is not None:
            v["health"] = _num(hp, 3)
        mm = _msg(vs, 12)
        if mm is not None:
            v["mode"] = MODE.get(_int(mm, 1))
            v["spooled"] = _bool(mm, 2)
        qt = _msg(vs, 13)                                           # the quantum drive (5.0)
        if qt is not None:
            rem = _f64(qt, 6)
            v["qt"] = {"state": QT_STATE.get(_int(qt, 1)), "spool": _num(_f32(qt, 2), 3), "calibration": _num(_f32(qt, 3), 3),
                       "dest": _loc_name(_msg(qt, 4)), "eta_s": _opt(qt, 5, 1),
                       "remaining_m": None if rem is None or rem != rem else round(rem)}
        out["vehicle"] = v
    wf = _msg(top, 4)
    if wf is not None:
        out["weapons"] = {"preset": _str(wf, 3), "preset_index": _int(wf, 2),
                          "guns": [{"name": clean_name(_str(w, 1)), "powered": _bool(w, 2), "ready": _bool(w, 3),
                                    "in_preset": _bool(w, 4)} for w in _msgs(wf, 4)],
                          "countermeasures": [{"type": {1: "decoy", 2: "noise"}.get(_int(c, 1), "?"), "n": _int(c, 2)} for c in _msgs(wf, 5)]}
    ef = _msg(top, 5)
    if ef is not None:
        out["events"] = [EVENTS.get(_int(e, 1)) for e in _msgs(ef, 1) if EVENTS.get(_int(e, 1))]
    af = _msg(top, 6)
    if af is not None:
        vi, st, en = _msg(af, 1), _msg(af, 2), _msg(af, 3)
        a = {}
        if vi is not None:
            a.update(health=_gauge(vi, 1), oxygen=_gauge(vi, 2), hunger=_gauge(vi, 3), thirst=_gauge(vi, 4), body_temp=_gauge(vi, 5),
                     heart_rate=_num(_f32(vi, 7), 0), gravity=_num(_f32(vi, 8), 2), pressure=_num(_f32(vi, 9), 2))
            if 10 in vi:
                a["intoxication"] = _int(vi, 10)
        if st is not None:
            a.update(locomotion=LOCO.get(_int(st, 1)), role=ROLE.get(_int(st, 2)), seat=clean_name(_str(st, 3)),
                     auec=_i64(st, 4, None))
            if 5 in st:
                a["operator"] = OPERATOR.get(_int(st, 5))
            lo = _msg(st, 6)
            if lo is not None:                                      # where you are, by name (5.0)
                a["location"] = {"path": [_loc_name(x) for x in _msgs(lo, 1)], "jurisdiction": _loc_name(_msg(lo, 2)),
                                 "armistice": _bool(lo, 3)}
            ct = _msg(st, 7)
            if ct is not None:                                      # the tracked contract (5.0): details once per revision
                c = {"rev": _int(ct, 1)}
                de = _msg(ct, 2)
                if de is not None:
                    ob = _msg(de, 4)
                    c["details"] = {"id": _str(de, 1), "title": _str(de, 2), "giver": _str(de, 3),
                                    "objective": _str(ob, 1) if ob is not None else None,
                                    "done": _int(de, 5), "total": _int(de, 6), "ends_ms": _i64(de, 7, None)}
                a["contract"] = c
            if 8 in st or 9 in st:                                  # (5.0, which sends your handle: a CrimeStat left out is 0)
                a["crime_stat"] = _int(st, 8)
            if 9 in st:
                a["player"] = _str(st, 9)
        if en is not None:
            t = _f32(en, 1)
            a.update(outside_temp=None if t <= -273 else _num(t), radiation=_num(_f32(en, 2), 3), breathable=_bool(en, 3))
        out["actor"] = a
    gf = _msg(top, 9)
    if gf is not None:                                              # game state (5.0: always there)
        g = {"state": GAME_STATE.get(_int(gf, 1)), "menu": _bool(gf, 2), "mode": _str(gf, 3)}
        db = _msg(gf, 5)
        if db is not None:                                          # only with server.game.telemetry.debug.displayinfo
            net, srv = _msg(db, 7), _msg(db, 8)
            g["debug"] = {"fps": _num(_f32(db, 1)), "frame_ms": _num(_f32(db, 2), 2), "gpu_ms": _opt(db, 5, 2),
                          "ping_ms": _num(_f32(net, 1), 0) if net is not None else None,
                          "loss_pct": _num(_f32(net, 2), 2) if net is not None else None,
                          "server_fps": _num(_f32(srv, 1)) if srv is not None else None,
                          "universe_ms": _i64(db, 9, None), "shard_id": _str(db, 10) or None, "shard": _str(db, 11) or None}
        out["game"] = g
    return out


# ---------------------------------------------------------------- finding the camera view in the stream
# Quantum doesn't know whether (or where) the stream says first- or third-person. The finder records every small
# number in the frames for a while (paths like "6/2/9": field 9 inside 2 inside 6) while you switch views, and keeps
# the one that changes right after each camera press and at no other time. Saved, it's read from every frame.
def flatten(b, prefix="", depth=0, out=None):
    """Raw frame bytes -> {path: value} for every varint and 4-byte field, nested messages followed 5 deep.
    Bytes that don't read as a message (strings, packed lists) are left out."""
    out = {} if out is None else out
    try:
        m = parse(b)
    except Exception:
        return out
    for f, vals in m.items():
        for k, v in enumerate(vals):
            path = f"{prefix}{f}" + (f"#{k}" if len(vals) > 1 else "")
            if isinstance(v, int):
                out[path] = v
            elif isinstance(v, (bytes, bytearray)):
                if len(v) == 4:                      # a float or fixed int, or a small nested message: both kept
                    out[path] = struct.unpack("<I", v)[0]
                if depth < 5 and len(v) > 1:
                    flatten(v, path + "/", depth + 1, out)
    return out


class CameraFinder:
    """One look for the camera field: frames and camera presses for `seconds`, then find()."""
    WINDOW = 1.2               # s after a press that a change counts as its doing

    def __init__(self, seconds=45):
        self.started, self.until = time.time(), time.time() + seconds
        self.frames, self.presses, self.result = [], [], None
        self._last = None

    @property
    def running(self):
        return self.result is None and time.time() < self.until

    def add(self, now, flat):
        if not self.running:
            return
        if self._last is None or flat != self._last or now - self.frames[-1][0] > 1:
            self.frames.append((now, flat))         # only frames that changed (or one a second), to keep it small
            self._last = flat

    def press(self, now):
        if self.running:
            self.presses.append(now)

    def find(self):
        """{"ok", "path", "first": [values seen in first-person], "values", "hits", "presses"} or {"ok": False, "why"}."""
        if len(self.presses) < 2:
            self.result = {"ok": False, "why": "Switch views at least twice (three or four times is better) while it looks"}
            return self.result
        if len(self.frames) < 10:
            self.result = {"ok": False, "why": "No telemetry came in. Is Game telemetry on and are you spawned in?"}
            return self.result
        changes = {}
        # The stream leaves a field out when it's 0 (protobuf does), so a field coming or going counts as a change,
        # as long as the message holding it came in both times
        prev = self.frames[0][1]
        for t, fl in self.frames[1:]:
            for k in set(prev) | set(fl):
                if prev.get(k) != fl.get(k) and _parent_in(prev, k) and _parent_in(fl, k):
                    changes.setdefault(k, []).append(t)
            prev = fl
        near = lambda t: any(0 <= t - p <= self.WINDOW for p in self.presses)
        best = None
        for k, ts in changes.items():
            hits = sum(1 for p in self.presses if any(0 <= t - p <= self.WINDOW for t in ts))
            stray = sum(1 for t in ts if not near(t))
            vals = {fl.get(k) for _, fl in self.frames if _parent_in(fl, k)}
            if hits < max(2, int(len(self.presses) * 0.6 + 0.5)) or stray > 1 or len(vals) > 8:
                continue
            score = (hits - 3 * stray, k.count("/"), -len(vals))     # the most specific field wins a tie
            if best is None or score > best[0]:
                best = (score, k, hits, vals)
        if not best:
            self.result = {"ok": False, "why": "Nothing in the stream changed with the camera. The game may not send it"}
            return self.result
        _, k, hits, vals = best
        first = sorted({fl.get(k, 0) for t, fl in self.frames if _parent_in(fl, k) and t < self.presses[0]})
        self.result = {"ok": True, "path": k, "first": first, "values": sorted(v if v is not None else 0 for v in vals),
                       "hits": hits, "presses": len(self.presses)}
        return self.result


def _parent_in(flat, path):
    """Did the message holding this field come in this frame? (A top-level field: always.)"""
    if "/" not in path:
        return True
    par = path.rsplit("/", 1)[0] + "/"
    return any(k.startswith(par) for k in flat)


def read_path(raw, path):
    """The value at a flatten() path in one frame (0 when the field's left out), or None when the message holding
    it isn't in this frame."""
    try:
        fl = flatten(raw)
    except Exception:
        return None
    return fl.get(path, 0) if _parent_in(fl, path) else None


# ---------------------------------------------------------------- the reader
class Telemetry(threading.Thread):
    """Listens to the game's telemetry while it's switched on. state() gives the latest of everything."""

    def __init__(self, port=DEFAULT_PORT, on_event=None, on_port=None):
        super().__init__(daemon=True, name="game-telemetry")
        self.port = int(port or DEFAULT_PORT)
        self.on_port = on_port                # fn(port): the game turned out to serve on another port (saved)
        self.may_discover = None              # fn() -> bool: you've been spawned in a while (the app sets it)
        self._listen = None                   # what the game is listening on, last looked at: {at, game, ports}
        self.enabled = False
        self.on_event = on_event              # fn(name, at): spawn, dead, downed, enter_seat... (the app's notes)
        self.on_frame = None                  # fn(frame, at): every decoded frame (session stats, earnings)
        self._lock = threading.Lock()
        self._wake = threading.Event()
        self._call = None
        self._status, self._error = "off", None
        self._latest, self._at, self._frames = {}, 0.0, []
        self._events = []                     # [(name, at)], newest last
        self._balance = None                  # last aUEC balance seen (kept through pauses)
        self._vehicle = None                  # last vehicle seen, and when you left it
        # 5.0's passphrase. pass_manual: pasted in Settings (wins). pass_fn: fn() -> find_passphrase(...), looked up
        # again every PASS_RECHECK_S and right after a refusal. 4.10 needs none: with none found, none is sent.
        self.pass_manual = None
        self.pass_fn = None
        self._pass = {"value": None, "source": None, "at": 0.0}
        self._pass_refused = None             # the passphrase the game last refused (its source, never shown)
        self.cfg_port_fn = None               # fn() -> port from USER.cfg (grpc.client.server.port) or None
        self._cfg_port_at = 0.0
        self._contract = None                 # the tracked contract (5.0): details come once per revision, kept here

    # the app's switch
    def set_enabled(self, on, port=None):
        if port:
            self.port = int(port)
        self.enabled = bool(on)
        if not on:
            self._cancel()
            with self._lock:
                self._status, self._error, self._latest = "off", None, {}
        self._wake.set()

    PASS_RECHECK_S = 20

    def set_passphrase(self, text):
        """Settings: the pasted passphrase (None or "" goes back to finding it by itself). Reconnects with it."""
        self.pass_manual = text or None
        self._pass_refused = None
        self._pass["at"] = 0.0
        self._cancel()
        self._wake.set()

    def _passphrase(self, force=False):
        """-> (passphrase or None, source: "manual" / "user.cfg" / "profile" / None)."""
        if self.pass_manual:
            return self.pass_manual, "manual"
        now = time.time()
        if self.pass_fn and (force or now - self._pass["at"] > self.PASS_RECHECK_S):
            try:
                r = self.pass_fn() or {}
            except Exception:
                r = {}
            self._pass = {"value": r.get("value"), "source": r.get("source"), "at": now}
        return self._pass["value"], self._pass["source"]

    def _port_check(self):
        """5.0's USER.cfg can move the port (grpc.client.server.port): follow it, at most every 15 s."""
        now = time.time()
        if not self.cfg_port_fn or now - self._cfg_port_at < 15:
            return
        self._cfg_port_at = now
        try:
            p = self.cfg_port_fn()
        except Exception:
            p = None
        if p and p != self.port:
            self.port = p
            if self.on_port:
                try:
                    self.on_port(p)
                except Exception:
                    pass

    def _cancel(self):
        c = self._call
        if c is not None:
            try:
                c.cancel()
            except Exception:
                pass

    def run(self):
        backoff = 3
        while True:
            if not self.enabled:
                self._wake.wait(5)
                self._wake.clear()
                continue
            try:
                import grpc                    # optional dependency: only needed with telemetry on
            except Exception:
                with self._lock:
                    self._status, self._error = "no_grpc", "grpcio isn't installed in this copy of Quantum"
                self._wake.wait(30)
                self._wake.clear()
                continue
            with self._lock:
                if self._status not in ("connected", "paused"):
                    self._status = "waiting"
            self._port_check()
            pw, src = self._passphrase()
            # sent whenever there is one: 5.0 needs it, 4.10 doesn't look at it
            md = (("authorization", f"Bearer {pw}"),) if pw else None
            try:
                with grpc.insecure_channel(f"localhost:{self.port}") as ch:
                    stream = ch.unary_stream(METHOD, request_serializer=lambda _: b"", response_deserializer=lambda b: b)
                    self._call = stream(None, wait_for_ready=False, metadata=md)
                    for raw in self._call:
                        if not self.enabled:
                            break
                        self._frame(raw)
                        backoff = 3
                with self._lock:
                    if self._status != "off":
                        self._status = "waiting"
            except Exception as e:
                code = getattr(e, "code", lambda: None)()
                name = getattr(code, "name", "") if code is not None else ""
                if self.enabled and name == "UNAUTHENTICATED":
                    # 5.0: no passphrase sent, or not the one the game has (the player pressed Regenerate). Look
                    # again straight away; a new one found is tried at once, the same one waits (no burst of tries:
                    # the game locks every call out for a second after one).
                    self._pass_refused = src or "none"
                    new_pw, _ = self._passphrase(force=True)
                    with self._lock:
                        self._status, self._error = "auth", AUTH_HINT
                    self._call = None
                    self._wake.wait(1.5 if new_pw and new_pw != pw else 10)
                    self._wake.clear()
                    backoff = 3
                    continue
                if self.enabled and name == "RESOURCE_EXHAUSTED":
                    with self._lock:                 # 5.0 locks calls out for up to a second after wrong passphrases
                        self._status, self._error = "waiting", None
                    self._call = None
                    self._wake.wait(1.5)
                    self._wake.clear()
                    continue
                with self._lock:
                    if not self.enabled:
                        self._status = "off"
                    elif name in ("UNAVAILABLE", "DEADLINE_EXCEEDED", "CANCELLED", ""):
                        # the game isn't serving it (not running, or not switched on): kept as a hint, not an error
                        det = getattr(e, "details", None)
                        self._status, self._error = "waiting", (det() if callable(det) else str(e))[:200] or None
                    else:
                        self._status, self._error = "error", f"{name}: {getattr(e, 'details', lambda: str(e))()}"[:200]
                if self.enabled and name in ("UNAVAILABLE", "") and self._discover():
                    backoff = 1                  # found where the game really serves it: try that straight away
            finally:
                self._call = None
            self._wake.wait(backoff)
            self._wake.clear()
            backoff = min(30, backoff * 2)

    def _discover(self):
        """Nothing on our port: look at what Star Citizen is actually listening on (Windows), at most every 15 s.
        If it serves on another port, switch to it (and tell the app to save it). True if the port changed."""
        if os.name != "nt" or (self._listen and time.time() - self._listen["at"] < 15):
            return False
        if self.may_discover and not self.may_discover():
            return False                      # not spawned (long enough): the game doesn't serve it yet
        try:
            pids = game_pids()
            ports = listening_ports(pids) if pids else []
        except Exception:
            pids, ports = [], []
        with self._lock:
            self._listen = {"at": time.time(), "game": bool(pids), "ports": ports}
        if ports and (self.port not in ports or len(ports) > 1):
            # not ours, or ours and still refused: the next one it listens on (each tried in turn)
            self.port = ports[(ports.index(self.port) + 1) % len(ports)] if self.port in ports else ports[0]
            if self.on_port:
                try:
                    self.on_port(self.port)
                except Exception:
                    pass
            return True
        return False

    def _frame(self, raw):
        try:
            d = decode(raw)
        except Exception:
            return
        now = time.time()
        f = getattr(self, "finder", None)
        if f is not None and f.running:
            f.add(now, flatten(raw))
        cp = getattr(self, "cam_path", None)
        if cp:
            v = read_path(raw, cp["path"])
            self.cam_val = (v, now) if v is not None else getattr(self, "cam_val", None)
        pr = getattr(self, "probe", None)
        if pr and now < pr["until"]:
            self._probe_add(pr, raw, d)
        if self._pass_refused:
            self._pass_refused = None                       # frames coming in: the passphrase (or none) is accepted
        with self._lock:
            self._status, self._error = "connected", None
            self._at = now
            self._n = getattr(self, "_n", 0) + 1            # frames so far (keysender's typing check waits for new ones)
            self._frames.append(now)
            while self._frames and now - self._frames[0] > FPS_WINDOW:
                self._frames.pop(0)
            if "vehicle" in d:
                self._hold(d["vehicle"], now)
                self._vehicle = {**d["vehicle"], "at": now}
            elif self._vehicle and not self._vehicle.get("left"):
                self._vehicle = {**self._vehicle, "left": now}
            act = d.get("actor")
            if act is not None and "player" in act:          # 5.0 frame: the tracked contract, or none tracked
                c = act.get("contract")
                if c is None:
                    self._contract = None
                elif c.get("details") is not None:
                    self._contract = {"rev": c.get("rev"), **c["details"]}
                elif self._contract is not None and self._contract.get("rev") != c.get("rev"):
                    self._contract = {**self._contract, "rev": c.get("rev"), "stale": True}   # its new details are on the way
            bal = (d.get("actor") or {}).get("auec")
            if bal is not None:
                self._balance = {"auec": bal, "at": now}
            new = d.get("events") or []
            for ev in new:
                self._events.append((ev, now))
            del self._events[:-30]
            self._latest = d
        if self.on_frame:
            try:
                self.on_frame(d, now)
            except Exception:
                pass
        for ev in new:
            if self.on_event:
                try:
                    self.on_event(ev, now)
                except Exception:
                    pass

    @staticmethod
    def _probe_add(pr, raw, d):
        """Settings › Game telemetry › Check what the game sends: which parts of the ship's data come in, as raw
        field numbers (VehicleState: 10 shields, 11 hull, 12 NAV/SCM) and as Quantum reads them."""
        try:
            pr["frames"] += 1
            vf = _msg(parse(raw), 3)
            vs = _msg(vf, 2) if vf is not None else None
            if vs is not None:
                pr["vehicle"] += 1
                for f in vs:
                    pr["raw"][str(f)] = pr["raw"].get(str(f), 0) + 1
            for k, x in (d.get("vehicle") or {}).items():
                if x is not None:
                    pr["read"][k] = pr["read"].get(k, 0) + 1
            if (d.get("actor") or {}).get("auec") is not None:
                pr["auec"] += 1
            if pr["sample"] is None and vs is not None and 10 in vs:
                pr["sample"] = (d.get("vehicle") or {}).get("shields")
        except Exception as e:
            pr["error"] = str(e)

    def _hold(self, v, now):
        """The game doesn't send a ship's shields, hull and NAV/SCM mode in every frame: a frame without them made those
        items blink out of the bar until the next one that had them. The last reading is kept for the same ship for
        HOLD_S seconds, so they stay put; a ship with no shields (or a new ship) still shows none. Called under the lock."""
        held = getattr(self, "_held", None)
        if held is None or held.get("name") != v.get("name"):
            held = self._held = {"name": v.get("name")}
        for k in HELD_KEYS:
            if v.get(k) is not None:
                held[k] = (v[k], now)
            elif k in held and now - held[k][1] <= HOLD_S:
                v[k] = held[k][0]

    # The ship's switches, as the stream has them: what a letter typed outside the chat box would flip (lights, gear,
    # power to engines / shields / weapons…, coupled, cruise, NAV/SCM). keysender types /showlocation a letter at a time
    # while you're in a vehicle and stops the moment one of these changes.
    TYPING_KEYS = ("lights", "gear", "vtol", "coupled", "cruise", "mode")

    def typing_watch(self):
        """(frames so far, time of the newest, the switches) while you're in a vehicle and frames are coming in, else
        None (on foot, menus, telemetry off)."""
        with self._lock:
            now = time.time()
            v = (self._latest or {}).get("vehicle") if self.enabled and self._status == "connected" else None
            if not v or not self._at or now - self._at > 1.0:
                return None
            sig = tuple(v.get(k) for k in self.TYPING_KEYS) + tuple(sorted((v.get("power") or {}).items()))
            return getattr(self, "_n", 0), self._at, sig

    def state(self):
        """{on, status, error, fps, age, vehicle, weapons, actor, balance, events} for the page."""
        with self._lock:
            now = time.time()
            st = self._status
            if st == "connected" and now - self._at > STALE_S:
                st = "paused"                                   # menus, loading or not spawned
            gs = ((self._latest or {}).get("game") or {}).get("state")
            if st == "connected" and gs in ("front_end", "loading"):
                st = "paused"                                   # 5.0 says so outright: main menu or loading
            fps = len(self._frames) / FPS_WINDOW if self._frames and now - self._frames[-1] < STALE_S else 0
            d = self._latest if st == "connected" else {}
            pw_src = "manual" if self.pass_manual else self._pass.get("source")
            return {"on": self.enabled, "status": st, "error": self._error if st in ("error", "no_grpc", "auth") else None,
                    "auth": {"source": pw_src, "refused": bool(self._pass_refused)},
                    "game": d.get("game"), "contract": self._contract if st == "connected" else None,
                    "detail": self._error if st == "waiting" else None, "port": self.port, "fps": round(fps, 1),
                    "age": round(now - self._at, 1) if self._at else None,
                    "vehicle": d.get("vehicle"), "weapons": d.get("weapons"), "actor": d.get("actor"),
                    "last_vehicle": self._vehicle, "balance": self._balance, "listen": self._listen,
                    "events": [{"type": e, "at": t} for e, t in self._events[-8:]]}


# ---------------------------------------------------------------- what's running (Windows tools only, no extra packages)
def _run(cmd, timeout=10):
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, errors="replace",
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout or ""


def _pids(image):
    out = _run(["tasklist", "/FI", f"IMAGENAME eq {image}", "/FO", "CSV", "/NH"])
    pids = []
    for line in out.splitlines():
        cells = [c.strip('"') for c in line.split('","')]
        if len(cells) > 1 and cells[0].strip('"').lower() == image.lower() and cells[1].isdigit():
            pids.append(int(cells[1]))
    return pids


def game_pids():
    return _pids("StarCitizen.exe")


def listening_ports(pids):
    """Ports those processes listen on, on this PC only (loopback first). From netstat -ano."""
    want, found = {str(p) for p in pids}, []
    for proto in ("TCP", "TCPv6"):
        for line in _run(["netstat", "-ano", "-p", proto]).splitlines():
            parts = line.split()
            if len(parts) >= 5 and parts[3].upper() == "LISTENING" and parts[4] in want:
                addr, _, port = parts[1].rpartition(":")
                if port.isdigit():
                    found.append((0 if addr in ("127.0.0.1", "[::1]") else 1, int(port)))
    return [p for _, p in sorted(set(found))]


LAUNCHER_EXE = "RSI Launcher.exe"


def launcher_path(log_path=None):
    """Where the RSI Launcher is: the running one's path, else the usual places next to the game."""
    try:
        out = _run(["powershell", "-NoProfile", "-Command",
                    "(Get-Process -Name 'RSI Launcher' -ErrorAction SilentlyContinue | Select-Object -First 1).Path"], timeout=15).strip()
        if out and Path(out).exists():
            return out
    except Exception:
        pass
    cands = []
    if log_path:
        root = Path(log_path).parent.parent.parent           # ...\Roberts Space Industries
        cands.append(root / "RSI Launcher" / LAUNCHER_EXE)
    for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), os.environ.get("LOCALAPPDATA")):
        if base:
            cands += [Path(base) / "Roberts Space Industries" / "RSI Launcher" / LAUNCHER_EXE, Path(base) / "Programs" / "RSI Launcher" / LAUNCHER_EXE]
    return next((str(c) for c in cands if c.exists()), None)


def _spawn_launcher(path, env):
    """Start the RSI Launcher on its own: no console, and not tied to Quantum's. Its output goes nowhere (before,
    it inherited Quantum's console: the launcher's log filled Quantum's CMD window, and that window stayed open
    after Quantum closed because the launcher was still holding it)."""
    subprocess.Popen([path], cwd=str(Path(path).parent), env=env, close_fds=True,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     creationflags=getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))


def launcher_running():
    """Is the RSI Launcher running? (Windows; elsewhere never.)"""
    return os.name == "nt" and bool(_pids(LAUNCHER_EXE))


def _windows_of(pids):
    """Top-level windows of these processes: [(hwnd, visible, title)], largest first."""
    import ctypes
    from ctypes import wintypes
    user32 = ctypes.windll.user32
    want, found = set(pids), []
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def each(h, _):
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
        if pid.value in want and not user32.GetWindow(h, 4):          # GW_OWNER: owned popups aren't the main window
            n = user32.GetWindowTextLengthW(h)
            buf = ctypes.create_unicode_buffer(n + 1)
            user32.GetWindowTextW(h, buf, n + 1)
            r = wintypes.RECT()
            user32.GetWindowRect(h, ctypes.byref(r))
            area = max(0, r.right - r.left) * max(0, r.bottom - r.top)
            found.append((h, bool(user32.IsWindowVisible(h)), buf.value, area))
        return True
    user32.EnumWindows(proc(each), 0)
    found.sort(key=lambda w: (w[1], bool(w[2]), w[3]), reverse=True)
    return [(h, vis, title) for h, vis, title, _a in found]


def focus_launcher(path=None):
    """Bring the running RSI Launcher to the front. Its window, restored if minimised; when it's only in the tray
    (no visible window), its exe is started again, which brings the open one forward (expected, not yet checked on a
    real PC). -> True when done."""
    import ctypes
    pids = _pids(LAUNCHER_EXE)
    if not pids:
        return False
    user32 = ctypes.windll.user32
    wins = [w for w in _windows_of(pids) if w[1] and w[2]]
    if wins:
        h = wins[0][0]
        # Windows only lets a program take the front right after a key press: Alt tapped first, the usual way round
        user32.keybd_event(0x12, 0x38, 0, 0)
        user32.keybd_event(0x12, 0x38, 2, 0)
        if user32.IsIconic(h):
            user32.ShowWindow(h, 9)                                   # SW_RESTORE
        user32.ShowWindow(h, 5)                                       # SW_SHOW
        user32.BringWindowToTop(h)
        return bool(user32.SetForegroundWindow(h))
    path = path or launcher_path()
    if not path:
        return False
    try:
        _spawn_launcher(path, dict(os.environ))                       # (in the tray: start it again to show it)
        return True
    except OSError:
        return False


def start_launcher(log_path=None, telemetry=True):
    """The sidebar's Start Launcher button: start the RSI Launcher if it isn't running, or bring it to the front if it
    is (never closes anything).
    With telemetry on, it's given the setting directly too, so the game it starts serves its telemetry.
    -> {ok, error, path, already}."""
    if os.name != "nt":
        return {"ok": False, "error": "Only on Windows"}
    if _pids(LAUNCHER_EXE):
        return {"ok": True, "already": True, "focused": focus_launcher()}   # running: brought to the front
    path = launcher_path(log_path)
    if not path:
        return {"ok": False, "error": "Couldn't find the RSI Launcher. Start it from the Start menu once and Quantum will find it after that"}
    env = dict(os.environ, **({"GRPC_CLIENT_SERVER_ENABLED": "true"} if telemetry else {}))
    try:
        _spawn_launcher(path, env)
    except OSError as e:
        return {"ok": False, "error": f"Couldn't start the RSI Launcher: {e}", "path": path}
    return {"ok": True, "path": path}


def restart_launcher(log_path=None):
    """Close the RSI Launcher and start it again with the telemetry setting given to it directly, so the game it
    starts serves its telemetry (whatever Windows' own copy of the setting says). Refused while Star Citizen runs:
    the game only reads it when it starts, and Quantum never closes the game for you. -> {ok, error, path}."""
    if os.name != "nt":
        return {"ok": False, "error": "Only on Windows"}
    if game_pids():
        return {"ok": False, "game_running": True, "error": "Close Star Citizen first: it only reads the setting when it starts"}
    path = launcher_path(log_path)
    if not path:
        return {"ok": False, "error": "Couldn't find the RSI Launcher. Quit it from its icon by the clock and start it again yourself"}
    if _pids(LAUNCHER_EXE):
        _run(["taskkill", "/IM", LAUNCHER_EXE, "/T", "/F"], timeout=20)
        for _ in range(20):
            if not _pids(LAUNCHER_EXE):
                break
            time.sleep(0.5)
    env = dict(os.environ, GRPC_CLIENT_SERVER_ENABLED="true")
    try:
        _spawn_launcher(path, env)
    except OSError as e:
        return {"ok": False, "error": f"Couldn't start the RSI Launcher: {e}", "path": path}
    return {"ok": True, "path": path}


# ---------------------------------------------------------------- switching the game's side on
def _channels(log_path):
    """The game channel folders (LIVE, PTU...) next to Game.log: where USER.cfg goes."""
    folders = set()
    if log_path:
        p = Path(log_path).parent
        folders.add(p)
        if p.parent.exists():
            for ch in ("LIVE", "PTU", "EPTU", "TECH-PREVIEW"):
                if (p.parent / ch / "Bin64").exists() or (p.parent / ch / "Game.log").exists():
                    folders.add(p.parent / ch)
    return sorted(folders)


CFG_LINE = re.compile(r"(?im)^\s*server\.game\.telemetry\.enabled\s*=\s*1\b")
CFG_PASS = re.compile(r"(?im)^[ \t]*server\.game\.telemetry\.passphrase(?:[ \t]*=[ \t]*|[ \t]+)(.*?)[ \t]*$")
CFG_PORT = re.compile(r"(?im)^[ \t]*grpc\.client\.server\.port(?:[ \t]*=[ \t]*|[ \t]+)(\d+)")


def check_passphrase(text):
    """What the player pasted -> (passphrase or None for blank, error or None). The game's own rules: trimmed,
    printable ASCII only, at most 128 characters."""
    p = (text or "").strip().strip('"').strip()
    if not p:
        return None, None
    if any(not (0x20 <= ord(c) <= 0x7E) for c in p):
        return None, "The passphrase can only hold plain letters, numbers and symbols (printable ASCII)"
    if len(p) > PASS_MAX:
        return None, f"The passphrase is longer than {PASS_MAX} characters"
    return p, None


def _read(path):
    try:
        return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else ""
    except OSError:
        return ""


def _ordered_channels(log_path):
    """The game channel folders, the one Game.log is in (the build you last ran) first."""
    chans = _channels(log_path)
    own = Path(log_path).parent if log_path else None
    return sorted(chans, key=lambda c: (own is None or c != own, str(c)))


def _profile_files(channel):
    """Every client's default profile under a channel folder (USER/Client/<n>/Profiles/default/attributes.xml),
    newest first. Folder names compared without case, like Windows does."""
    def child(d, name):
        try:
            return next((p for p in d.iterdir() if p.name.lower() == name.lower()), None)
        except OSError:
            return None
    user = child(channel, "USER")
    clients = child(user, "Client") if user else None
    found = []
    try:
        entries = list(clients.iterdir()) if clients else []
    except OSError:
        entries = []
    for c in entries:
        prof = child(c, "Profiles") if c.is_dir() else None
        dflt = child(prof, "default") if prof else None
        f = child(dflt, "attributes.xml") if dflt else None
        if f and f.is_file():
            try:
                found.append((f.stat().st_mtime, f))
            except OSError:
                pass
    return [f for _, f in sorted(found, key=lambda x: -x[0])]


def _profile_passphrase(xml_text):
    """The GameTelemetryPassphrase row of a profile's attributes.xml -> (passphrase or None, bad: bool)."""
    import xml.etree.ElementTree as ET
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return None, False
    for a in root.iter("Attr"):
        if a.get("name") == PASS_ATTR:
            p, err = check_passphrase(a.get("value"))
            return p, bool(err)
    return None, False


def find_passphrase(log_path):
    """The 5.0 telemetry passphrase, without asking: USER.cfg's server.game.telemetry.passphrase line, else the one the
    game saved in your player profile. Game.log's channel is looked in first. -> {"value", "source", "channel"};
    value None when there's none (4.10, or telemetry never switched on in 5.0's options). Never logged."""
    for ch in _ordered_channels(log_path):
        m = CFG_PASS.findall(_read(ch / "USER.cfg"))
        if m:
            p, _ = check_passphrase(m[-1])
            if p:
                return {"value": p, "source": "user.cfg", "channel": ch.name}
        for f in _profile_files(ch):
            p, _ = _profile_passphrase(_read(f))
            if p:
                return {"value": p, "source": "profile", "channel": ch.name}
    return {"value": None, "source": None, "channel": None}


def cfg_port(log_path):
    """grpc.client.server.port from the USER.cfg of Game.log's channel (5.0 lets you move the port), or None."""
    if not log_path:
        return None
    m = CFG_PORT.findall(_read(Path(log_path).parent / "USER.cfg"))
    try:
        p = int(m[-1]) if m else None
    except ValueError:
        return None
    return p if p and 1024 <= p <= 65535 else None


def _env_set():
    """Is GRPC_CLIENT_SERVER_ENABLED=true saved for your Windows user? (Read from the registry: Quantum's own
    environment only has it after Quantum restarts.) None off Windows."""
    if os.name != "nt":
        return None
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            v, _ = winreg.QueryValueEx(k, "GRPC_CLIENT_SERVER_ENABLED")
        return str(v).strip().lower() in ("true", "1", "yes")
    except OSError:
        return False


def game_ready(log_path=None):
    """Is the game's side switched on? {env, channels: [{name, cfg}], configured, known}.
    known: False while Quantum hasn't found Game.log, so it can't look for USER.cfg."""
    env = _env_set()
    ch = []
    for f in _channels(log_path):
        try:
            text = (f / "USER.cfg").read_text(encoding="utf-8", errors="replace") if (f / "USER.cfg").exists() else ""
        except OSError:
            text = ""
        ch.append({"name": f.name, "cfg": bool(CFG_LINE.search(text))})
    configured = (env is not False) and bool(ch) and all(c["cfg"] for c in ch)
    return {"env": env, "channels": ch, "configured": configured, "known": bool(ch)}


def setup_game(log_path=None):
    """Turn the game's telemetry server on for this PC: the 4.10 environment variable (for your Windows user) and,
    for 5.0, the USER.cfg line in the game channel folders next to Game.log (LIVE, PTU...). -> {ok, did: [...], error}.
    Takes effect the next time the RSI Launcher and the game start."""
    did, errs = [], []
    if os.name == "nt":
        try:
            r = subprocess.run(["setx", "GRPC_CLIENT_SERVER_ENABLED", "true"], capture_output=True, text=True, timeout=20,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if r.returncode == 0:
                did.append("Set GRPC_CLIENT_SERVER_ENABLED=true for your Windows user (4.10)")
            else:
                errs.append((r.stderr or r.stdout or "setx failed").strip()[:150])
        except Exception as e:
            errs.append(f"Couldn't set the environment variable: {e}")
    folders = _channels(log_path)
    for f in folders:
        cfg = f / "USER.cfg"
        try:
            text = cfg.read_text(encoding="utf-8", errors="replace") if cfg.exists() else ""
            if re.search(r"(?im)^\s*server\.game\.telemetry\.enabled\s*=\s*1\b", text):
                did.append(f"{f.name}\\USER.cfg already has it")
                continue
            text = re.sub(r"(?im)^\s*server\.game\.telemetry\.enabled\s*=.*\n?", "", text)
            if text and not text.endswith("\n"):
                text += "\n"
            cfg.write_text(text + "server.game.telemetry.enabled = 1\n", encoding="utf-8")
            did.append(f"Added server.game.telemetry.enabled = 1 to {f.name}\\USER.cfg (5.0)")
        except Exception as e:
            errs.append(f"{f.name}\\USER.cfg: {e}")
    if not folders:
        errs.append("Quantum hasn't found your Game.log yet, so it doesn't know where USER.cfg goes")
    return {"ok": bool(did), "did": did, "error": "; ".join(errs) or None}


def camera_third(t, now=None):
    """From a reader with a camera field set (t.cam_path): True third-person, False first, None not known (no field,
    or no frame for 3 s: menus, loading)."""
    cp, cv = getattr(t, "cam_path", None), getattr(t, "cam_val", None)
    if not cp or not cv or (now or time.time()) - cv[1] > 3:
        return None
    return cv[0] not in cp.get("first", [])
