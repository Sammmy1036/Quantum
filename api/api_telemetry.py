"""Api, part of: Star Citizen's local game telemetry (game/telemetry.py). On by default; it can be turned off in Settings > Game telemetry.

A mixin of app.py's Api (class Api(... TelemetryMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py.

With it on, the live view (get_live's "telemetry") carries your ship's and your character's state straight from the
game, which the page uses for more detail: the ship you're flying with its speed, fuel, shields and warning lights,
your health and oxygen, your aUEC balance (the Cart says whether you can afford it), and being downed or killed the
moment it happens. Everything else still comes from Game.log and /showlocation."""
from qbase import *  # noqa: F401,F403
from game import telemetry as telemetry_mod
from game import session_stats as session_mod
from game import deadreckon


class TelemetryMixin:
    def _tel_start(self):
        """At start-up: the reader thread, switched on only if you turned it on in Settings."""
        self._tel = telemetry_mod.Telemetry(self._settings.get("telemetry_port") or telemetry_mod.DEFAULT_PORT,
                                            on_event=self._tel_event, on_port=self._tel_port_found)
        # the game's ports are only looked at once you've been spawned in for a minute (before, nothing serves it)
        def spawned_a_while():
            tr = getattr(self, "_tracker", None)
            at = tr and tr.in_pu and (tr.spawned_at or tr.pu_at)
            return bool(at) and time.time() - at > 60
        self._tel.may_discover = spawned_a_while
        # 5.0's passphrase and port: found by itself in USER.cfg or the game's saved profile (next to Game.log), or
        # pasted in Settings. 4.10 has neither: nothing is found and nothing is sent, as before.
        def log_path():
            return getattr(getattr(self, "_tracker", None), "log_path", None)
        self._tel.pass_fn = lambda: telemetry_mod.find_passphrase(log_path())
        self._tel.cfg_port_fn = lambda: telemetry_mod.cfg_port(log_path())
        self._tel.pass_manual = self._settings.get("telemetry_passphrase") or None
        # session stats and the earnings log, from every frame (game/session_stats.py)
        self._sess = session_mod.SessionStats(HERE / "earnings.json", lambda: getattr(self, "_tracker", None),
                                              ctype_fn=self._contract_type, kind_fn=lambda: getattr(self, "_cm_kinds", None))
        # what each commodity is (ore, salvage…), for telling a Miner's sale from a Trader's: from the wiki, fetched
        # in the background (a sale is never held up by it), again daily
        def kinds_loop():
            while True:
                try:
                    k = self._gear.commodity_kinds()
                    if k:
                        self._cm_kinds = k
                except Exception:
                    pass
                time.sleep(6 * 3600)
        threading.Thread(target=kinds_loop, daemon=True, name="commodity-kinds").start()
        self._tel.on_frame = self._tel_frame
        threading.Thread(target=self._auto_showloc_loop, daemon=True, name="auto-showlocation").start()
        threading.Thread(target=self._stats_sync_loop, daemon=True, name="stats-sync").start()   # api_jobs.py
        self._tel.start()
        self._tel.set_enabled(bool(self._settings.get("telemetry_on", True)))

    # ---- The camera view, for typing /showlocation only in first-person (keysender.py): counted from your camera
    # presses, in a seat and on foot apart, each with its own number of views. (Telemetry doesn't carry it:
    # a look for it in the stream found nothing that changes with the camera.)
    def _cam_context(self):
        """"seat" / "foot" / None: telemetry's locomotion while it's coming in, else the log's seat changes."""
        t = getattr(self, "_tel", None)
        lat = getattr(t, "_latest", None) if t is not None and t.enabled else None
        if lat and time.time() - (getattr(t, "_at", 0) or 0) < 5:
            loco = (lat.get("actor") or {}).get("locomotion")
            if loco == "seated":
                return "seat"
            if loco in ("on_foot", "eva"):
                return "foot"
        veh = getattr(self._tracker, "vehicle", None) or {}
        if veh.get("seat") is True:
            return "seat"
        if veh.get("seat") is False:
            return "foot"
        return None

    TERMINAL_HOLD_S = 30        # s after the log last showed a terminal in use: still at it (it doesn't log closing it)

    def _ui_busy(self):
        """Why an automatic /showlocation shouldn't press Enter right now, from the log, or None."""
        tr = getattr(self, "_tracker", None)
        at = getattr(tr, "terminal_at", 0) or 0
        if at and 0 <= time.time() - at < self.TERMINAL_HOLD_S:
            return "you're using a terminal (freight elevator or kiosk); it's typed once you step away"
        return None

    def _cam_wire(self):
        """Hook the camera counting up to where you are (called once telemetry and the sender exist)."""
        t, snd = getattr(self, "_tel", None), getattr(self, "_sender", None)
        if t is None or snd is None or getattr(self, "_cam_wired", False):
            return
        self._cam_wired = True
        snd.context = self._cam_context
        snd.vehicle_watch = t.typing_watch             # typing checked letter by letter against your ship's switches
        snd.ui_busy = self._ui_busy
        snd.set_cam_cycle((self._settings.get("autoloc") or {}).get("cam_views") or {})
        ms = (self._settings.get("autoloc") or {}).get("cam_min_ms")
        if isinstance(ms, (int, float)):
            snd.cam_min_hold = max(0, min(500, ms)) / 1000.0
        snd.set_guards((self._settings.get("autoloc") or {}).get("guards") or {})
        snd.set_chatbox((self._settings.get("autoloc") or {}).get("chatbox"))
        snd.on_chatbox = self._keep_chatbox

    def set_typing_guards(self, guards):
        """Settings > Hotkeys: the Caps Lock, chat and camera checks before /showlocation is typed, on or off."""
        self._cam_wire()
        self._sender.set_guards(guards or {})
        self._settings.setdefault("autoloc", {})["guards"] = dict(self._sender.guards)
        self._save_settings()
        return {"ok": True, "guards": dict(self._sender.guards)}

    def _keep_chatbox(self, d):
        """The sender learned (or dropped) the chat window: keep it in settings."""
        al = self._settings.setdefault("autoloc", {})
        if d:
            al["chatbox"] = d
        else:
            al.pop("chatbox", None)
        self._save_settings()

    def learn_chat_box(self):
        """Settings > Hotkeys > Learn: find the chat box on screen (keysender.learn_chat_box), so /showlocation is only
        typed once the box is seen open. Kept in settings."""
        self._cam_wire()
        r = self._sender.learn_chat_box()               # (kept in settings through _keep_chatbox)
        return {"ok": True, "scores": r["chatbox"].get("scores")} if r.get("ok") else r

    def forget_chat_box(self):
        """Settings > Hotkeys > Forget: back to following chat from your key presses."""
        self._sender._use_chatbox(None, "forgotten in settings")
        return {"ok": True}

    def reset_typing_state(self, which="all"):
        """Settings > Hotkeys > Reset beside Caps Lock, Chat in game or Camera view (or all three): back to the
        defaults, Caps Lock disabled, chat showing, first-person. Paused automatic sends go again."""
        if which not in ("caps", "chat", "camera", "all"):
            return {"ok": False, "error": "Nothing to reset"}
        msg = self._sender.reset_state(which)
        return {"ok": True, "done": msg}

    def set_cam_min_hold(self, ms):
        """Settings > Hotkeys: how long a stick or gamepad camera button has to be held before Quantum counts a view
        change (a lighter tap the game ignores isn't counted). 0 counts every press."""
        try:
            ms = max(0, min(500, int(ms)))
        except (TypeError, ValueError):
            return {"ok": False, "error": "Pick a length"}
        self._sender.cam_min_hold = ms / 1000.0
        self._settings.setdefault("autoloc", {})["cam_min_ms"] = ms
        self._save_settings()
        return {"ok": True, "cam_min_ms": ms}

    def set_cam_cycle(self, ctx, n):
        """Settings: presses of the camera button that bring you back to first-person, in a seat or on foot."""
        self._cam_wire()
        self._sender.set_cam_cycle({ctx: n})
        al = self._settings.setdefault("autoloc", {})
        al.pop("cam_cycle", None)                     # (test builds' per-input counts)
        al["cam_views"] = dict(self._sender.cam_cycle)
        self._save_settings()
        return {"ok": True, "cam_cycle": dict(self._sender.cam_cycle)}

    # ---- Quantum jumps from telemetry. Game.log doesn't always log them: in 4.x builds a jump can go by with no
    # "selected point" or "arrived at final destination" line at all (a jump to HDMS-Hadley, Nov 2026). Two signs:
    #   frozen     in a jump the game stops updating the ship's own readings: speed, vertical speed and radar
    #              altitude stay exactly as they were when the drive engaged (235.7 m/s, -0.1 m/s, 11265 m for 27 s
    #              in a recorded hop from HDMS-Edmond), while the altitude keeps changing (up to 78 km and back) or
    #              stops coming. The moment those readings move again (3.1 m/s, radar altitude = altitude), the
    #              jump has ended. Hovering is told apart: there the altitude holds still too, level with the radar's.
    #   speed      above 20 km/s: the drive is engaged (some builds send it), back under 2.5 km/s: ended.
    # Quantum fuel isn't used: the game sends it as 0 for now.
    TQ_MIN_S = 4.0           # s in a jump before it counts (was 2: steady flight in the air passed for a short jump)
    TQ_END_S = 2.0           # s back under 2.5 km/s: the jump has ended (the speed sign)
    TQ_FROZEN_S = 3.0        # s of exactly the same speed and radar altitude (with the altitude moving) before it's a freeze
    TQ_FROZEN_ALT = 1500     # m the altitude must move during the freeze, far beyond what the frozen vertical speed allows
    TQ_REPEAT_S = 120        # s: a jump's end seen only by telemetry types /showlocation at most this often
    TQ_HINT_S = 60           # s a jump hint holds back the air /showlocation

    def _tq_end(self, now, how):
        if self._tq_start and now - self._tq_start >= self.TQ_MIN_S:
            self._tel_qt_arrived = now                     # (read by _auto_showloc_tick)
            try:
                self._sender._event(f"telemetry: quantum jump ended ({how})")
            except Exception:
                pass
        self._tq_start, self._tq_how = None, None

    def _tel_quantum(self, v, now):
        if not v or v.get("flight_data") is False or v.get("landed"):
            self._fz = None
            return
        sp, vs, ra, alt = v.get("speed"), v.get("vspeed"), v.get("radar_alt"), v.get("altitude")
        if not getattr(self, "_tq_start", None):
            self._tq_start = None
        # --- 5.0: the drive says outright whether it's traveling. Used whenever the game sends it; the two 4.10
        # signs below are only for builds that don't.
        qd = v.get("qt")
        if qd and qd.get("state"):
            self._fz = None
            if qd["state"] == "traveling":
                if not self._tq_start or self._tq_how != "drive":
                    self._tq_start, self._tq_how = now, "drive"
                self._tq_hint = now
                self._tq_last = now
            elif self._tq_start:
                self._tq_end(now, "the quantum drive reported arrival")
            elif qd["state"] == "aligning":
                self._tq_hint = now                         # spooling up to jump: hold back the air /showlocation
            return
        # --- the freeze
        key = (sp, ra)                                     # (vertical speed flickers -0.1 / 0 in a jump: not used)
        fz = getattr(self, "_fz", None)
        if sp is not None and ra is not None and fz and fz["key"] == key:
            # In a jump the altitude races (km a second) while the speed, vertical speed and radar altitude hold
            # still, or it stops coming at all. Flying steadily in the air (speed at the limiter, the radar out of
            # range) holds speed and radar still too, but the altitude only moves as fast as you climb: that used to
            # count as a 1 s "jump", and its "end" typed /showlocation over and over while flying in atmosphere.
            span = now - fz["since"]
            if alt is None or fz["alt"] is None:
                moved = True                               # no altitude (out in space, or it stopped coming): as before
            else:
                d_alt = abs(alt - fz["alt"])
                moved = d_alt > self.TQ_FROZEN_ALT and d_alt > 5 * abs(vs or 0) * span + 300
            if now - fz["since"] >= self.TQ_FROZEN_S and moved and not self._tq_start:
                self._tq_start, self._tq_how = fz["since"], "frozen"
                self._tq_hint = now
                try:
                    self._dr_objs()[0].drop()              # flying on at the frozen speed would be a wrong estimate
                except Exception:
                    pass
        else:
            if self._tq_start and self._tq_how == "frozen":
                self._tq_end(now, "the ship's readings moved again")
            self._fz = {"key": key, "since": now, "alt": alt} if sp is not None and ra is not None else None
        # --- the speed
        if sp is not None and sp > deadreckon.QT_MIN_SPEED:
            if not self._tq_start:
                self._tq_start, self._tq_how = now, "speed"
            if self._tq_how == "speed":
                self._tq_last = now
        elif self._tq_start and self._tq_how == "speed" and (sp is None or sp < 2500) and now - self._tq_last > self.TQ_END_S:
            self._tq_end(self._tq_last + 0.5, "speed dropped out of quantum")

    TQ_FADE_S = 1.0          # s of frozen readings with the altitude racing: enough to fade the navigation guide

    def _tel_in_jump(self, now=None):
        """Telemetry says you're in a quantum jump right now (a destination only plotted, or the drive spooling up,
        isn't one). For the navigation guide, which fades out for the jump: a wrong guess there costs a blink, so the
        freeze counts after 1 s instead of the 3 s that a jump's end (and its /showlocation) needs."""
        now = now or time.time()
        tel = getattr(self, "_tel", None)
        if tel is None or not tel.enabled or now - (getattr(tel, "_at", 0) or 0) > 5:
            return False
        if getattr(self, "_tq_start", None):
            return True
        fz, v = getattr(self, "_fz", None), (tel.state() or {}).get("vehicle") or {}
        alt = v.get("altitude")
        if not fz or fz["alt"] is None or alt is None or fz["key"] != (v.get("speed"), v.get("radar_alt")):
            return False
        span = now - fz["since"]
        return span >= self.TQ_FADE_S and abs(alt - fz["alt"]) > 5 * abs(v.get("vspeed") or 0) * span + 300

    # ---- Developer tools: debugging aids (Record a quantum jump, below) hidden from everyone else. On with
    # "dev_tools": true in settings.json, or Ctrl+Shift+D in the app (which saves it there); off by default.
    def dev_tools(self):
        return {"on": bool(self._settings.get("dev_tools"))}

    def set_dev_tools(self, on):
        if on:
            self._settings["dev_tools"] = True
        else:
            self._settings.pop("dev_tools", None)
        self._save_settings()
        return self.dev_tools()

    # ---- Recording a jump (Settings > Game telemetry > Record a quantum jump): what the game sends, twice a second
    # for 5 minutes, to qt_trace.csv in Quantum's folder, with what Game.log said meanwhile. For working out how
    # to tell a jump's end from telemetry in builds where the log leaves it out.
    def qt_trace_start(self, seconds=300):
        if not self._settings.get("dev_tools"):
            return {"ok": False, "error": "Developer tools are off"}
        t = getattr(self, "_tel", None)
        if t is None or not t.enabled:
            return {"ok": False, "error": "Turn Game telemetry on first"}
        f = HERE / "qt_trace.csv"
        try:
            f.write_text("time,speed,vspeed,altitude,radar_alt,heading,mode,spooled,q_fuel,h_fuel,landed,locomotion,"
                         "quantum_seen,log_qt_selected,log_qt_arrived,log_where\n", encoding="utf-8")
        except OSError as e:
            return {"ok": False, "error": f"Couldn't write {f}: {e}"}
        self._qtrace = {"file": f, "until": time.time() + int(seconds), "last": 0.0, "n": 0}
        return {"ok": True, "file": str(f), "until": self._qtrace["until"]}

    def telemetry_probe(self, start=False, seconds=20):
        """Check what the game sends (Settings › Game telemetry, developer tools): for `seconds`, count which parts of
        the ship's data arrive, raw and as Quantum reads them, so a missing stat shows whether the game left it out."""
        t = getattr(self, "_tel", None)
        if t is None or not t.enabled:
            return {"ok": False, "error": "Turn game telemetry on first."}
        if start:
            t.probe = {"until": time.time() + int(seconds), "frames": 0, "vehicle": 0, "raw": {}, "read": {}, "auec": 0,
                       "sample": None, "error": None}
        pr = getattr(t, "probe", None)
        if not pr:
            return {"ok": True, "state": "idle"}
        left = pr["until"] - time.time()
        return {"ok": True, "state": "recording" if left > 0 else "done", "left": max(0, round(left)),
                **{k: v for k, v in pr.items() if k != "until"}}

    def qt_trace_status(self):
        r = getattr(self, "_qtrace", None)
        if not r:
            return {"ok": True, "state": "idle"}
        left = r["until"] - time.time()
        return {"ok": True, "state": "recording" if left > 0 else "done", "left": max(0, round(left)), "rows": r["n"],
                "file": str(r["file"])}

    def _qt_trace(self, d, now):
        r = getattr(self, "_qtrace", None)
        if not r or now > r["until"] or now - r["last"] < 0.5:
            return
        r["last"] = now
        v, a = (d or {}).get("vehicle") or {}, (d or {}).get("actor") or {}
        q, w = self._tracker.qt or {}, self._tracker.where or {}
        row = [time.strftime("%H:%M:%S", time.localtime(now)) + f".{int(now % 1 * 10)}", v.get("speed"), v.get("vspeed"),
               v.get("altitude"), v.get("radar_alt"), v.get("heading"), v.get("mode"), v.get("spooled"), v.get("q_fuel"),
               v.get("h_fuel"), v.get("landed"), a.get("locomotion"), "yes" if getattr(self, "_tq_start", None) else "",
               q.get("selected") or "", q.get("arrived") or "", w.get("code") or ""]
        try:
            with r["file"].open("a", encoding="utf-8") as f:
                f.write(",".join("" if x is None else str(x).replace(",", ";") for x in row) + "\n")
            r["n"] += 1
        except OSError:
            r["until"] = 0

    def _tel_frame(self, d, now):
        """Every telemetry frame: session stats, and your estimated position between readings (deadreckon.py)."""
        try:
            v = (d or {}).get("vehicle") or {}
            try:
                self._tel_quantum(v, now)
                self._qt_trace(d, now)
            except Exception:
                pass
            if v.get("altitude") is not None and not v.get("landed"):
                self._alt_seen = now                       # in a planet's or moon's atmosphere, flying (Auto /showlocation)
            elif v.get("flight_data") and v.get("altitude") is None and not v.get("landed"):
                self._space_seen = now                     # flying with no altitude: out in space (left the air)
            self._sess.frame(d, now)
        finally:
            dr, qt = self._dr_objs()
            dr.frame(d, now)
            qt.frame(d, now)
            self._odo().frame(d, now)

    def _odo(self):
        """How far you can have moved since a moment (deadreckon.Odometer): the death marker's accuracy check."""
        if getattr(self, "_pos_odo", None) is None:
            self._pos_odo = deadreckon.Odometer()
        return self._pos_odo

    def _dr_objs(self):
        """The two position estimators. Not self._dr: that name is the datarunner submitter's (app.py)."""
        if getattr(self, "_pos_dr", None) is None:
            self._pos_dr, self._pos_qt = deadreckon.DeadReckoner(), deadreckon.QuantumTrack()
        return self._pos_dr, self._pos_qt

    # Bodies dead reckoning skips: stationary asteroids, treated like stations (lower-case names)
    DR_STATIC_BODIES = frozenset({"delamar"})

    def _dr_high(self, info, spot=None):
        """Is this reading (or the place you just landed at / left) well above its body, where dead reckoning
        from the compass heading means nothing? The same line the route uses for a stop that isn't on the ground."""
        if spot:
            L = self._db.locations.get(spot)
            if L is not None and L.kind == "surface" and hasattr(self, "_ground_stop") and not self._ground_stop(L):
                return True
        b = self._db.bodies.get(info.get("body") or "")
        loc = info.get("local")
        if b is None or not loc or not getattr(b, "radius_m", None):
            return False
        alt = math.hypot(*loc) - b.radius_m
        return alt > max(50_000, b.radius_m * 0.15)

    def _position_estimate(self, info, p, psys, approx, t):
        """For get_live's "player_est": where you probably are now, from telemetry since your last reading.
        Flying over a planet or moon: dead reckoning from that reading. In a quantum jump: along the way to
        its destination. None when there's nothing better than the reading itself."""
        dr, qtk = self._dr_objs()
        q = self._tracker.qt or {}
        jumping = q.get("selected") and not q.get("arrived") and t - q["selected"] < 1800
        tel = getattr(self, "_tel", None)
        if jumping and tel is not None and tel.enabled and t - (getattr(tel, "_at", 0) or 0) < 5:
            # Telemetry coming in: a jump the log plotted but never logged arriving from (4.x builds can leave the
            # arrival out) isn't still going on once telemetry has you out of quantum, or a reading since says where
            # you are. (It kept the map on "you, in quantum" and no estimate from your reading, for 30 minutes.)
            ended = getattr(self, "_tel_qt_arrived", 0) or 0
            if ended > q["selected"] or (self._player_t or 0) > q["selected"] + 5 and not getattr(self, "_tq_start", None):
                jumping = False
        if not jumping:
            qtk.end()
        # A new real reading on a planet or moon starts the dead reckoning again from it. So does landing at or taking
        # off from a known place (the log says which, and when): flying out of Lorville is tracked from Lorville.
        spot, spot_at, how = getattr(self, "_spot_now", None) or (None, 0, None)
        if p and not approx and info.get("body") and info.get("local"):
            key, at = (info["t"], info["body"]), info["t"]
        elif p and approx and approx == spot and how in ("landed", "left", "jump") and info.get("body") and info.get("local"):
            key, at = ("spot", spot, spot_at), spot_at
        else:
            key = at = None
        if key and self._dr_high(info, spot if key[0] == "spot" else None):
            # Well above a moon or planet (Grim HEX, high over Yela in its asteroid belt; an orbital station): out
            # there the game's compass heading isn't a direction over the ground, so there's nothing to estimate
            # from. Like Levski, the map keeps your last reading until the next /showlocation.
            key = None
        if key and str(info.get("body") or "").strip().lower() in self.DR_STATIC_BODIES:
            # A stationary asteroid (Delamar, Levski's rock) is treated like a station: no estimate from your heading.
            # It has no pole for the game's compass to point at, so the heading went the wrong way on the map.
            # The map keeps your last reading until the next /showlocation.
            key = None
        if key:
            if getattr(self, "_dr_fix", None) != key:
                self._dr_fix = key
                b = self._db.bodies[info["body"]]
                # a quantum arrival is above the place at a guessed height: telemetry's altitude takes over
                dr.anchor(b.name, b.radius_m, tuple(info["local"]), at, abs_alt=bool(key[0] == "spot" and how == "jump"))
        else:
            # A place the log named ("log": its zone or traffic control) isn't a position to steer from, and it isn't
            # a reason to throw away a dead reckoning still going from your last reading either. Once that place had
            # won (you hovered or set down without the log calling it a landing) it was dropped on every refresh,
            # and flying on to the next stop the compass stayed off until the next /showlocation.
            if dr.body and not (approx and spot and approx == spot and how == "log"):
                dr.drop()
            self._dr_fix = None
        if jumping and p and psys:
            # from where you were when you started it: the dead-reckoned spot if you'd flown since the reading
            if getattr(qtk, "_j", None) is None or qtk._j.get("key") != q["selected"]:
                e0 = dr.estimate(t)
                start = p
                if e0 and info.get("body") == e0["body"]:
                    start = self._db.bodies[e0["body"]].to_global(e0["local"], t)
                qtk.begin(q["selected"], start, psys)
            L = self._db.locations.get(q.get("place") or "")
            if L is not None and L.system == psys:
                e = qtk.estimate(self._db.qt_arrival_pos(L, t), t)   # above a city, not on it
                if e:
                    body = self._db.body_near(e["pos"], psys)
                    out = {"how": "qt", "to": L.name, **e, "body": None}
                    if body:
                        loc = body.to_local(e["pos"], t)
                        out.update(body=body.name, local=loc)
                    return out
            return None
        e = dr.estimate(t)
        if not e or not info.get("body") or e["body"] != info["body"]:
            return None
        b = self._db.bodies[e["body"]]
        lat, lon, alt = b.lat_lon_alt(e["local"])
        return {"how": "dr", "system": psys, "pos": b.to_global(e["local"], t), "lat": lat, "lon": lon, "alt": alt, **e}

    # ---- Auto /showlocation (Settings > Hotkeys): typed for you once a quantum jump ends, and once when you come
    # into a planet's or moon's atmosphere (telemetry starts reporting your altitude and heading), so the map knows
    # where you are without a key press. Each is sent once per event, queued until it's safe to type (keysender.request_auto).
    AUTO_LOC_QT_DELAY = 1          # s after the jump ends (was 4): as soon as you're out of the quantum tunnel
    AUTO_LOC_ATMO_DELAY = 3        # s after altitude first shows: the readings have settled
    AUTO_LOC_ATMO_GAP = 30         # s without altitude before a new atmosphere entry counts (not a flicker)
    AUTO_LOC_ONCE_S = 45           # a jump's end and entering the air within this: one /showlocation, not two
    # Once you're in a planet's air, you stay "in" it until you're seen flying in space (no altitude) for
    # AUTO_LOC_ATMO_GAP, or a quantum jump ends. Landing, getting out, a telemetry gap or the altitude flickering
    # off don't count as leaving: they used to, so circling over a city typed /showlocation again and again.
    AUTO_LOC_ATMO_COOLDOWN = 180   # s: no "entered the air" send this soon after any reading (yours or automatic)
    AUTO_LOC_ATMO_STALE = 1800     # s with no altitude at all (not even in space, e.g. telemetry off): start afresh

    def _auto_loc_cfg(self):
        a = self._settings.get("auto_showloc") or {}
        return {"after_qt": bool(a.get("after_qt")), "atmo": bool(a.get("atmo")), "death": bool(a.get("death", True))}

    def set_auto_showloc(self, after_qt=None, atmo=None, death=None):
        """Settings > Hotkeys > Automatic /showlocation: after a quantum jump, on entering an atmosphere, when you
        go down or die (on by default: the reading marks where it happened on the map)."""
        a = self._settings.setdefault("auto_showloc", {})
        if after_qt is not None:
            a["after_qt"] = bool(after_qt)
        if atmo is not None:
            a["atmo"] = bool(atmo)
        if death is not None:
            a["death"] = bool(death)
        self._save_settings()
        return {"ok": True, **self._auto_loc_cfg()}

    # ---- Where you died: downed or killed (telemetry's event, or Game.log's), the next /showlocation within
    # DEATH_READING_S (typed for you, or by you: you can still type it while downed) is pinned on the map with a
    # skull until you clear it (live["death_spot"], Settings-free: the marker's own Clear button).
    DEATH_READING_S = 300
    DEATH_SAME_S = 90           # downed then dead (bled out) within this: one death, one /showlocation

    def _death_seen(self, st, now, cfg):
        tr = self._tracker
        cur = tr.cur or {}
        at = max([a for a in ((cur.get("at") if cur.get("dead") else None), getattr(self, "_tel_death_at", None)) if a],
                 default=None)
        if "death" not in st:
            st["death"] = at                         # one from before Quantum started isn't new
            return
        if not at or (st["death"] and at - st["death"] < self.DEATH_SAME_S):
            return
        st["death"] = at
        if now - at > 120:
            return                                   # the log read late (an old session)
        self._death_pending = {"at": at}
        try:
            self._death_fallback(at)                 # pinned now at the last known spot; a /showlocation refines it
        except Exception as e:
            print("death fallback:", e, flush=True)
        if cfg["death"]:
            st["sent_at"] = now
            self._sender.request_auto("auto: downed or killed")

    DEATH_MAX_ERR_M = 2000      # a spot only gets the skull if it's known to within this: close enough to find you
    DEATH_PLACE_ERR_M = 1000    # landed at a known place: somewhere on its pads and buildings

    def _death_fallback(self, at):
        """Pin where you died the moment the death is seen, without waiting for a /showlocation: a crush or a big hit
        kills you outright (no downed time to type it in), and while downed the screen fades to black so chat can't
        be seen. Each thing Quantum knows gives a spot and the most it can be off by:
          - the dead-reckoned spot (telemetry since your last reading): its own error, 30 m + 8% of the distance flown
          - your last /showlocation: plus the most telemetry says you can have moved since (deadreckon.Odometer)
          - the place the log has you landed at: its size, plus how far you can have moved since landing
        The best one is pinned (marked approximate, with its error) only if it's within DEATH_MAX_ERR_M. Otherwise no
        marker: 600 km flown since your reading, or telemetry off so there's no knowing, pins nothing rather than a
        skull somewhere you weren't. A /showlocation within DEATH_READING_S still puts the exact spot (_death_mark)."""
        odo = self._odo()
        with self._lock:
            cands = []
            dr, _qt = self._dr_objs()
            e = dr.estimate(at) if dr.body else None
            b = self._db.bodies.get(e["body"]) if e else None
            if b is not None and e.get("err_m") is not None:
                cands.append({"pos": [float(x) for x in b.to_global(e["local"], at)], "system": b.system,
                              "how": "estimate", "err_m": float(e["err_m"])})
            if self._player and self._player_t:
                q = self._tracker.qt or {}
                moved = odo.moved_between(self._player_t, at)
                if moved is not None and not (q.get("selected") and q["selected"] > self._player_t):
                    cands.append({"pos": [float(x) for x in self._player], "system": self._player_sys,
                                  "how": "reading", "err_m": 30.0 + moved})
            place, p_at, how = getattr(self, "_spot_now", None) or (None, 0, None)
            L = self._db.locations.get(place) if place and how == "landed" else None
            if L is not None:
                moved = odo.moved_between(p_at, at)
                if moved is not None:
                    cands.append({"pos": [float(x) for x in self._db.global_pos(L, at)], "system": L.system,
                                  "how": "place", "place": L.name, "err_m": self.DEATH_PLACE_ERR_M + moved})
            best = min(cands, key=lambda c: c["err_m"], default=None)
            if best is None or best["err_m"] > self.DEATH_MAX_ERR_M:
                print(f"death fallback: no marker (best {best['how']} within {best['err_m']:.0f} m)" if best
                      else "death fallback: no marker (nothing known: telemetry off, or no reading)", flush=True)
                return
            spot = {**best, "err_m": round(best["err_m"]), "t": at, "at": at, "approx": True}
            try:
                body = self._db.body_near(spot["pos"], spot["system"])
                if body:
                    local = body.to_local(spot["pos"], at)
                    lat, lon, alt = body.lat_lon_alt(local)
                    spot.update(body=body.name, local=[float(x) for x in local], lat=lat, lon=lon, alt=alt)
            except Exception as e2:
                print("death fallback body:", e2, flush=True)
            cur = self._tracker.cur or {}
            if cur.get("dead"):
                spot["cause"] = cur.get("cause")
            self._settings["death_spot"] = spot
            self._save_settings()

    def _death_mark(self, pos, t):
        """A /showlocation came in: if you went down or died just before, that's where. Called by _on_position."""
        pd = getattr(self, "_death_pending", None)
        if not pd or not (-5 <= t - pd["at"] <= self.DEATH_READING_S):
            return
        spawned = max(getattr(self, "_tel_spawn_at", 0) or 0, getattr(self._tracker, "spawned_at", 0) or 0)
        if spawned > pd["at"] + 1 and t >= spawned:
            self._death_pending = None               # you've respawned since: this reading is the bed, not the body
            return
        self._death_pending = None
        spot = {"pos": [float(x) for x in pos], "t": t, "at": pd["at"], "system": self._player_sys}
        try:
            body = self._db.body_near(pos, self._player_sys)
            if body:
                local = body.to_local(pos, t)
                lat, lon, alt = body.lat_lon_alt(local)
                spot.update(body=body.name, local=[float(x) for x in local], lat=lat, lon=lon, alt=alt)
        except Exception as e:
            print("death spot:", e, flush=True)
        cur = self._tracker.cur or {}
        if cur.get("dead"):
            spot["cause"] = cur.get("cause")
        self._settings["death_spot"] = spot
        self._save_settings()

    def clear_death_spot(self):
        """The death marker's Clear: you're not going back for it."""
        self._settings.pop("death_spot", None)
        self._death_pending = None
        self._save_settings()
        return {"ok": True}

    def _auto_showloc_loop(self):
        st = {"qt": None, "atmo_in": False, "atmo_since": None, "sent_at": 0.0}
        while True:
            time.sleep(0.25)               # checked 4 times a second, so the 1 s after a jump isn't stretched to 2
            try:
                self._auto_showloc_tick(st, time.time())
            except Exception as e:
                print("auto showlocation:", e, flush=True)

    def _auto_showloc_tick(self, st, now):
        cfg = self._auto_loc_cfg()
        tr = getattr(self, "_tracker", None)
        if tr and self._game_on():
            self._death_seen(st, now, cfg)              # (marks the spot even with the automatic send off)
        if not tr or not (cfg["after_qt"] or cfg["atmo"]) or not self._game_on():
            st.update(atmo_in=False, atmo_since=None)
            return
        q = tr.qt or {}
        # A jump's end: from Game.log's arrival line, or from telemetry (the speed dropping out of quantum), whichever
        # is newer. The two for one jump come seconds apart: see the 30 s rule below.
        tel_arr = getattr(self, "_tel_qt_arrived", None)
        arrived = max([a for a in (q.get("arrived"), tel_arr) if a], default=None)
        t = getattr(self, "_tel", None)
        tel_live = bool(t is not None and t.enabled and now - (getattr(t, "_at", 0) or 0) < 5)
        # In a jump: no atmosphere send. A jump that ends in a planet's air (to a city, say) shows altitude before
        # Game.log's "arrived" line is read, and both used to type /showlocation: the jump's end covers it.
        # With telemetry coming in, its speed says whether you're in one. (Going by the log alone, a destination
        # plotted and never arrived at, now that the log can leave the arrival out, held the air send back 30 min.)
        if tel_live:
            jumping = bool(getattr(self, "_tq_start", None)) or now - (getattr(self, "_tq_hint", 0) or 0) < self.TQ_HINT_S
        else:
            jumping = bool(q.get("selected") and not q.get("arrived") and now - q["selected"] < 1800)
        if not st.get("seen"):
            # A jump that ended before Quantum started isn't new. (This was `st["qt"] is None`, which also held with
            # no jump ever logged, so the first jump of a fresh Game.log never typed it.)
            st["seen"], st["qt"] = True, arrived
        elif cfg["after_qt"] and arrived and (not st["qt"] or arrived - st["qt"] > 30) and now - arrived >= self.AUTO_LOC_QT_DELAY \
                and not (arrived != q.get("arrived") and now - (st.get("tel_qt_sent") or 0) < self.TQ_REPEAT_S):
            st["qt"] = arrived
            if arrived != q.get("arrived"):
                st["tel_qt_sent"] = now                    # (only another telemetry-only jump end waits on this)
            # (the log read late, from an old session: skip) (just typed for entering the air: once is enough)
            # Skipped only for one typed for entering the air at or after the jump's end (the same arrival). One typed
            # before the jump (taking off a minute earlier, then a short hop across the planet) is another event: that
            # used to skip this one, so a quantum jump within a planet's air never got its /showlocation.
            if now - arrived < 120 and st["sent_at"] < arrived - 2:
                st["sent_at"] = now
                self._sender.request_auto("auto: quantum jump ended")
        elif not cfg["after_qt"]:
            st["qt"] = arrived
        seen = getattr(self, "_alt_seen", 0) or 0
        space = getattr(self, "_space_seen", 0) or 0
        # A quantum jump that ended since you came into the air: you may be somewhere else now (another planet's
        # air, or space), so the next time altitude shows counts as a new entry.
        if st["atmo_in"] and arrived and arrived > (st.get("atmo_at") or 0) + 2 and arrived == st["qt"]:
            st["atmo_in"], st["atmo_since"] = False, None
        if now - seen <= 2:
            if not st["atmo_in"]:
                st["atmo_since"] = st["atmo_since"] or now
                if jumping:
                    st["atmo_since"] = now                        # counted from the end of the jump, if at all
                elif now - st["atmo_since"] >= self.AUTO_LOC_ATMO_DELAY:
                    st["atmo_in"], st["atmo_at"] = True, now
                    # a jump just ended (in the air) and typed it or will: once is enough
                    just_jumped = arrived and 0 <= now - arrived < self.AUTO_LOC_ONCE_S and cfg["after_qt"]
                    # a reading came in a moment ago (typed by you, or by Quantum for a jump or a death) and no jump
                    # has ended since: the map already knows where you are
                    last = max(st["sent_at"], getattr(self, "_last_reading_at", 0) or 0,
                               getattr(self._sender, "_auto_sent_at", 0) or 0)
                    recent = now - last < self.AUTO_LOC_ATMO_COOLDOWN and not (arrived and arrived > last)
                    if cfg["atmo"] and now - st["sent_at"] > self.AUTO_LOC_ONCE_S and not just_jumped and not recent:
                        st["sent_at"] = now
                        self._sender.request_auto("auto: entered atmosphere")
        elif st["atmo_in"]:
            # still counted as in the air unless you've been seen flying in space since the last altitude, for a while
            if (space > seen and space - seen > self.AUTO_LOC_ATMO_GAP and now - space <= 5) or now - seen > self.AUTO_LOC_ATMO_STALE:
                st["atmo_in"], st["atmo_since"] = False, None
        else:
            st["atmo_since"] = None

    def _tel_flying(self, t=None):
        """Telemetry says you're in a ship, flying (not landed, moving), in the last few seconds. None without telemetry."""
        tel = getattr(self, "_tel", None)
        if tel is None or not getattr(tel, "enabled", False):
            return None
        if (t or time.time()) - (getattr(tel, "_at", 0) or 0) > 5:
            return None
        v = (tel.state() or {}).get("vehicle") or {}
        if not v:
            return False
        return not v.get("landed") and float(v.get("speed") or 0) > 3

    def _estimate_beats_log(self, how, t):
        """A place the log puts you at doesn't replace a live dead-reckoned position while telemetry still has you
        flying. Coming in to Lorville the log names the city's zone and traffic control ("log") and switches to
        its landing area ("landed") 10-15 km out, before you've touched down. Once telemetry says you've landed (or
        stopped), or there's no telemetry, the log's place wins as before. A take-off ("left") and a quantum
        arrival always do: the estimate starts again from there."""
        if how not in ("log", "landed"):
            return False
        dr, _ = self._dr_objs()
        # Anchored to your reading and flying counts too, before you've flown the 30 m the estimate needs. Out of a
        # quantum jump the city's traffic control and zone come in right after the /showlocation you type there: the
        # log's place won (for good: _spot_won), the dead reckoning was dropped, and the navigation guide went away.
        return (dr.estimate(t) is not None or dr.body is not None) and t - (dr.flying_at or 0) < 5

    def _tel_port_found(self, port):
        """The game serves its telemetry on another port than the one set: use that one from now on."""
        self._settings["telemetry_port"] = int(port)
        self._save_settings()
        try:
            watcher_mod.log_error(f"telemetry: the game serves on port {port}, switched to it")
        except Exception:
            pass

    def telemetry_restart_launcher(self):
        """Settings > Game telemetry > "Restart the RSI Launcher for me" (Windows): closes the launcher and starts it
        again with the setting, so the next game you start from it serves its telemetry. Refused while the game runs."""
        tr = getattr(self, "_tracker", None)
        r = telemetry_mod.restart_launcher(tr.log_path if tr else None)
        if r.get("ok"):
            self._settings["telemetry_launcher_at"] = int(time.time())
            self._save_settings()
        return r

    # ---- The RSI Launcher button at the foot of the sidebar (Settings > Window can hide it)
    def launcher_status(self):
        """{ok, available (Windows), running}. Asked every few seconds while the button shows; tasklist is
        only run once per 4 s however often the page asks."""
        now, c = time.time(), getattr(self, "_launch_st", None)
        if c and now - c[0] < 4:
            return c[1]
        try:
            running = telemetry_mod.launcher_running()
        except Exception:
            running = False
        r = {"ok": True, "available": os.name == "nt", "running": running}
        self._launch_st = (now, r)
        return r

    def start_launcher(self):
        """Start Launcher: starts the RSI Launcher (with the telemetry setting when telemetry is on)."""
        tr = getattr(self, "_tracker", None)
        try:
            r = telemetry_mod.start_launcher(tr.log_path if tr else None, bool(self._settings.get("telemetry_on", True)))
        except Exception as e:
            r = {"ok": False, "error": f"Couldn't start the RSI Launcher: {e}"}
        self._launch_st = None                          # ask again next time, not the cached "not running"
        return r

    def _contract_type(self, code, name):
        """A contract's mission data from the game files, for Jobs: {type ("Delivery", "Bounty Hunting"…), giver,
        reward, reward_max}; None if Quantum doesn't know it."""
        files = getattr(self, "_files", None)
        if not files or not getattr(files, "contracts", None):
            return None
        _uid, c = files.contracts.find(code, name)
        if not c:
            return None
        return {"type": c.get("type"), "giver": c.get("giver"), "reward": c.get("reward"), "reward_max": c.get("reward_max")}

    def _tel_event(self, name, at):
        """Spawn, death, downed, seat changes the moment the game sends them: shown as a note by the page."""
        n = (getattr(self, "_tel_note", None) or {}).get("n", 0) + 1
        self._tel_note = {"n": n, "type": name, "at": at}
        if name in ("downed", "dead"):
            self._tel_death_at = at                  # for the death /showlocation and its map marker
            if name == "dead":
                self._tel_dead_at = at               # the death notice overlay (downed isn't dead yet)
        elif name in ("spawn", "respawn"):
            self._tel_spawn_at = at                  # (a reading after this isn't where you died: _death_mark)
            try:
                self._sender.respawned()             # the game starts you in first-person, chat closed
            except Exception:
                pass

    def _tel_live(self):
        """For get_live: None while it's off (nothing changes on the page), else the reader's state."""
        t = getattr(self, "_tel", None)
        if not t or not t.enabled:
            return None
        st = t.state()
        self._tel_mark_seen(st)
        return {**st, "note": getattr(self, "_tel_note", None)}

    def _tel_mark_seen(self, st):
        """The first time data comes in, it's remembered: from then on Settings just says it's working."""
        if st.get("status") in ("connected", "paused") and not self._settings.get("telemetry_seen"):
            self._settings["telemetry_seen"] = int(time.time())
            self._save_settings()

    def telemetry_status(self):
        """For Settings: whether it's on, the reader's state (even while the game is closed), whether the game's side
        is switched on (environment variable, USER.cfg), when you set it up, and whether data has ever come in."""
        t = getattr(self, "_tel", None)
        on = bool(self._settings.get("telemetry_on", True))
        st = t.state() if t and on else None
        if st:
            if st.get("status") == "off":
                st["status"] = "waiting"          # just switched on: the reader hasn't run its first pass yet
            self._tel_mark_seen(st)
        tr = getattr(self, "_tracker", None)
        try:
            ready = telemetry_mod.game_ready(tr.log_path if tr else None)
        except Exception:
            ready = {"env": None, "channels": [], "configured": False, "known": False}
        return {"ok": True, "on": on, "port": t.port if t else telemetry_mod.DEFAULT_PORT, "state": st, "ready": ready,
                "auth": self._tel_auth(),
                "setup_at": self._settings.get("telemetry_setup_at"), "seen": self._settings.get("telemetry_seen"),
                "game_running": bool(tr and tr.game_running),
                # this game session's Game.log: did the game start its telemetry server? (None: no session read yet)
                "log": dict(getattr(tr, "tel_log", None) or {}) or None if tr else None,
                "in_game": bool(tr and tr.in_pu), "windows": os.name == "nt",
                # how long since you spawned in (the game only serves its telemetry from then on): problems are only
                # reported once you've been spawned for a while, never while you're loading in
                "spawned_ago": (time.time() - (tr.spawned_at or tr.pu_at)) if tr and tr.in_pu and (tr.spawned_at or tr.pu_at) else None,
                "launcher_at": self._settings.get("telemetry_launcher_at")}

    def telemetry_set_passphrase(self, text):
        """Settings > Game telemetry > Advanced: the 5.0 passphrase pasted from the game's options. Blank goes back to
        finding it by itself (USER.cfg or the game's profile). Kept in settings.json, which stays on this PC and off
        GitHub; it's only ever sent to the game, on this PC."""
        pw, err = telemetry_mod.check_passphrase(text)
        if err:
            return {"ok": False, "error": err}
        if pw:
            self._settings["telemetry_passphrase"] = pw
        else:
            self._settings.pop("telemetry_passphrase", None)
        self._save_settings()
        t = getattr(self, "_tel", None)
        if t:
            t.set_passphrase(pw)
        return {"ok": True, "manual": bool(pw)}

    def _tel_auth(self):
        """For Settings: where the passphrase comes from (never the passphrase itself)."""
        t = getattr(self, "_tel", None)
        if t is None:
            return {"source": None, "manual": False, "refused": False}
        _pw, src = t._passphrase()
        return {"source": src, "manual": bool(t.pass_manual), "refused": bool(t._pass_refused)}

    def telemetry_set(self, on, port=None):
        """Settings > Game telemetry: on or off (and the port, if the game was set to another)."""
        try:
            port = int(port) if port not in (None, "") else None
        except (TypeError, ValueError):
            port = None
        if port is not None and not (1024 <= port <= 65535):
            return {"ok": False, "error": "The port must be between 1024 and 65535"}
        self._settings["telemetry_on"] = bool(on)
        if port:
            self._settings["telemetry_port"] = port
        self._save_settings()
        t = getattr(self, "_tel", None)
        if t:
            t.set_enabled(bool(on), port)
        return {"ok": True, "on": bool(on), "state": self._tel_live()}

    def session_stats(self):
        """The Session window: this game session's stats, earnings today / this week, the latest balance changes."""
        s = getattr(self, "_sess", None)
        return {"ok": bool(s), **(s.summary() if s else {}), "synced_at": getattr(self, "_stats_synced", 0) or None,
                "signed_in": bool(self._account_token())}

    def earnings_clear(self):
        """Session window > Clear the earnings log (earnings.json)."""
        s = getattr(self, "_sess", None)
        if s:
            s.clear_log()
        tok, com = self._account_token(), getattr(self, "_community", None)
        if tok and com:                                   # the copy kept with the account too, or a sync brings it back
            try:
                com.stats(tok, "clear", {})
            except Exception:
                pass
        return self.session_stats()

    def telemetry_ui_get(self):
        """Where and how the player stats show (Settings > Game telemetry > Player stats), kept in settings.json."""
        return dict(self._settings.get("telemetry_ui") or {})

    def telemetry_ui_set(self, prefs):
        """Save the player stats placement: pos (float/top/bottom/left/right), look, shipcard, maponly."""
        ok = {"pos": ("float", "top", "bottom", "left", "right"), "look": ("bars", "tiles", "rings", "compact")}
        cur = dict(self._settings.get("telemetry_ui") or {})
        for k, v in (prefs or {}).items():
            if k in ok and v in ok[k]:
                cur[k] = v
            elif k in ("shipcard", "maponly"):
                cur[k] = bool(v)
            elif k == "v" and isinstance(v, int):
                cur[k] = v
            elif k == "items" and isinstance(v, dict):
                # the bar's items: order (ids) and the ones switched off. Ids are checked in the UI (unknown ones dropped)
                order = [str(x)[:16] for x in (v.get("order") or []) if isinstance(x, str)][:40]
                off = {str(x)[:16]: True for x, on in (v.get("off") or {}).items() if on}
                cur[k] = {"order": order, "off": off}
        self._settings["telemetry_ui"] = cur
        self._save_settings()
        return cur

    def telemetry_setup_game(self):
        """"Set up the game for me": switches the game's telemetry server on for this PC (the 4.10 environment
        variable and the 5.0 USER.cfg line). Takes effect when the RSI Launcher and the game next start."""
        r = telemetry_mod.setup_game(self._tracker.log_path if getattr(self, "_tracker", None) else None)
        if r.get("ok"):
            self._settings["telemetry_setup_at"] = int(time.time())
            self._save_settings()
        return {**self.telemetry_status(), **r}
