"""Api, part of: Squads (server: orgsquad.py). Group up with org members (and friends as guests) and see each other's
live stats from the game's telemetry.

A mixin of app.py's Api (class Api(... SquadMixin ...)): the methods are the Api's, `self` is the one Api.

  - While you're in a squad and Star Citizen is running, your stats go to the server every second: only the ones you
    chose to share (Org > Squads > What I share). The server keeps them in memory only, for 20 seconds, for your squad.
  - What you see of your squad mates is your own choice too (What I see); it only ever shows what they share.

Kept in settings.json under "squad": {"share": [stat ids], "see": [stat ids]}.
"""
from qbase import *  # noqa: F401,F403

# Stat ids, in the order the page lists them: id -> what it's called
SQ_STATS = (("hp", "Health"), ("o2", "Oxygen"), ("shields", "Shields"), ("hull", "Hull"), ("h", "Hydrogen fuel"),
            ("q", "Quantum fuel"), ("ship", "Ship"), ("place", "Location"), ("speed", "Speed"), ("alt", "Altitude"),
            ("mode", "NAV / SCM mode"), ("food", "Satiety"), ("drink", "Hydration"), ("temp", "Body temperature"),
            ("auec", "aUEC balance"), ("boost", "Boost"), ("heading", "Heading"), ("flight", "Flying / landed"),
            ("warn", "Warning lights"), ("cm", "Countermeasures"))
SQ_IDS = tuple(k for k, _ in SQ_STATS)
SQ_SHARE_DEFAULT = ("hp", "shields", "hull", "h", "ship", "place", "alt")           # quantum fuel off for now: its reading is unreliable
SQ_SEE_DEFAULT = ("hp", "o2", "shields", "hull", "h", "ship", "place", "speed", "alt")
SQ_SEND_EVERY = 1          # s between stat updates while in a squad and playing (its own loop: _sq_loop)
SQ_CHECK_EVERY = 120       # s between "am I in a squad?" checks while the game runs and the page isn't asking anyway
                           # (joining, leaving or accepting through Quantum updates it at once; a kick shows in the stats answer)


class SquadMixin:
    def _sq_cfg(self):
        c = self._settings.setdefault("squad", {})
        for k, d in (("share", SQ_SHARE_DEFAULT), ("see", SQ_SEE_DEFAULT)):
            if not isinstance(c.get(k), list):
                c[k] = list(d)
            c[k] = [x for x in c[k] if x in SQ_IDS]
        return c

    def _sq_st(self):
        st = self.__dict__.get("_sqs")
        if st is None:
            st = self._sqs = {"in": None, "checked": 0, "sent": 0, "focus_until": 0}
        return st

    # ---------------------------------------------------------------- what the page calls
    def squad(self, path="", body=None):
        """GET /v1/squad (path "") or POST /v1/squad/<path>. Adds your share/see choices to the answer."""
        path = str(path or "")
        if path and path not in ("create", "join", "leave", "invite", "respond", "kick", "lead", "rename"):
            return {"ok": False, "error": "Unknown request"}
        tok = self._account_token()
        if not tok:
            return {"ok": False, "signed_in": False, "error": "Sign in to your Quantum account first."}
        r = self._community.squad(tok, path, body if body is None else dict(body))
        ok = r.get("status") == "ok"
        st = self._sq_st()
        st["focus_until"] = time.time() + 15               # the page is open: keep things snappy
        if ok:
            st.update(**{"in": bool(r.get("squad")), "checked": time.time()})
            if st["in"]:
                self._fm_state()["wake"].set()            # send your stats straight away
        cfg = self._sq_cfg()
        err = {"unavailable": "The Quantum server doesn't have squads yet.", "http_404": "The Quantum server doesn't have squads yet.",
               "unreachable": "Couldn't reach the Quantum server. Trying again shortly.",
               "requests_limit_reached": "That's a lot in a short time. Wait a little and try again."}
        # what the game is sending about your ship right now, for the hint on your own card
        t = getattr(self, "_tel", None)
        v = ((t.state() if t is not None and t.enabled else {}) or {}).get("vehicle") or {}
        held = getattr(self, "_sq_hold", None) or {}
        # A ship stat you share that the game hasn't sent since you got in (Star Citizen 4.10.3 sends no shields, hull,
        # NAV/SCM mode or quantum fuel; 5.0 does): the Stats tab notes it beside that stat until it arrives.
        seen = getattr(self, "_sq_seen", None)
        if v and (not seen or seen.get("ship") != v.get("name")):
            seen = self._sq_seen = {"ship": v.get("name")}
        for k, have in (("shields", bool(v.get("shields")) or held.get("shields") is not None),
                        ("hull", v.get("health") is not None or held.get("hull") is not None),
                        ("mode", bool(v.get("mode") or held.get("mode"))),
                        ("q", bool(v.get("q_fuel")))):
            if v and have:
                seen[k] = True
        tel = {"vehicle": bool(v), "missing": [k for k in ("shields", "hull", "mode", "q")
                                               if v and k in cfg["share"] and not (seen or {}).get(k)]}
        return {**r, "ok": ok, "share": cfg["share"], "see": cfg["see"], "stats": [list(x) for x in SQ_STATS],
                "game_on": bool(self._game_on()), "tel": tel,
                "error": None if ok else (r.get("message") or err.get(r.get("status"), "Something went wrong. Try again."))}

    def squad_prefs(self, share=None, see=None):
        cfg = self._sq_cfg()
        if share is not None:
            cfg["share"] = [x for x in share if x in SQ_IDS]
        if see is not None:
            cfg["see"] = [x for x in see if x in SQ_IDS]
        self._save_settings()
        self._fm_state()["wake"].set()
        return {"ok": True, "share": cfg["share"], "see": cfg["see"]}

    # ---------------------------------------------------------------- your stats
    def _sq_stats(self):
        """Your shared stats from the game's telemetry (and the log's ship, and where you are), or None."""
        share = set(self._sq_cfg()["share"])
        t = getattr(self, "_tel", None)
        st = t.state() if t is not None and t.enabled else {}
        v, a = st.get("vehicle") or {}, st.get("actor") or {}
        pct = lambda x: None if x is None else max(0.0, min(100.0, float(x) * 100))
        gp = lambda g: None if not g or not g.get("max") else max(0.0, min(100.0, g["cur"] / g["max"] * 100))
        out = {}
        if "hp" in share: out["hp"] = gp(a.get("health"))
        if "o2" in share: out["o2"] = gp(a.get("oxygen"))
        if "food" in share: out["food"] = gp(a.get("hunger"))
        if "drink" in share: out["drink"] = gp(a.get("thirst"))
        if "temp" in share and a.get("body_temp"): out["temp"] = (a["body_temp"] or {}).get("cur")
        if v:
            if "shields" in share and v.get("shields"): out["shields"] = pct(v["shields"].get("level"))
            if "hull" in share: out["hull"] = pct(v.get("health"))
            if "h" in share: out["h"] = pct(v.get("h_fuel"))
            if "q" in share and v.get("q_fuel"): out["q"] = pct(v.get("q_fuel"))
            if "speed" in share: out["speed"] = v.get("speed")
            if "alt" in share: out["alt"] = v.get("altitude")
            if "mode" in share and v.get("mode"): out["mode"] = str(v["mode"]).upper()
            if "boost" in share and v.get("boost"): out["boost"] = pct((v["boost"] or {}).get("reserve"))
            if "heading" in share: out["heading"] = v.get("heading")
            if "flight" in share and v.get("flight_data") is not False:
                out["flight"] = "Landed" if v.get("landed") else "Gear down" if v.get("gear") == "deployed" else "Flying"
            if "warn" in share and v.get("warnings"):                 # the lights that are on, as the map's ship card shows them
                lv = {"nominal": "ok", "minor": "minor", "minor_flashing": "minor!", "major": "major", "major_flashing": "major!"}
                out["warn"] = ",".join(f"{n}:{lv[x]}" for n, x in v["warnings"].items() if x in lv) or None
        if "cm" in share:
            for c in ((st.get("weapons") or {}).get("countermeasures") or []):
                if c.get("type") in ("decoy", "noise") and isinstance(c.get("n"), int):
                    out["decoys" if c["type"] == "decoy" else "noise"] = c["n"]
        # The game sends a ship's shields, hull and NAV/SCM mode only in some frames (and none while it sits powered
        # down); telemetry keeps them 15 s. Keep the last ones for as long as you're in the same ship, so a mate's
        # card doesn't lose them between frames.
        sh0 = self._fm_my_ship() if v else None
        key = (sh0 or {}).get("ship") or v.get("name") or v.get("id")
        hold = getattr(self, "_sq_hold", None)
        if not v or not key or not hold or hold.get("key") != key:
            hold = self._sq_hold = {"key": key} if v and key else {}
        for k in ("shields", "hull", "mode"):
            if k in share and out.get(k) is not None:
                hold[k] = out[k]
            elif k in share and hold.get(k) is not None:
                out[k] = hold[k]
        bal = st.get("balance")
        bal = bal.get("auec") if isinstance(bal, dict) else bal                  # telemetry keeps {auec, at}
        if "auec" in share and isinstance(bal, (int, float)): out["auec"] = bal
        if "ship" in share:
            sh = sh0 if v else self._fm_my_ship()
            if sh:
                out.update(ship=sh["ship"], aboard=sh["aboard"])
        if "place" in share:
            me = self._fm_my_location()
            if me:
                out.update(place=me.get("place"), system=me.get("system"), body=me.get("body"))
        if a.get("locomotion"): out["loco"] = a["locomotion"]
        return {k: x for k, x in out.items() if x is not None}

    def _sq_loop(self):
        """Your stats to the squad once a second while you're in one and playing (the Friend Map's loop only runs
        every 3 s, so the squad has its own)."""
        while True:
            time.sleep(SQ_SEND_EVERY)
            try:
                st = self._sq_st()
                if st["in"] and self._game_on():
                    self._sq_tick()
            except Exception as e:
                print("squad:", e, flush=True)

    def _sq_tick(self):
        """Send your stats; now and then check you're in one. From the Friend Map's loop, and _sq_loop."""
        st, now = self._sq_st(), time.time()
        if not st.get("loop"):
            st["loop"] = True
            threading.Thread(target=self._sq_loop, daemon=True, name="squad-stats").start()
        lk = st.setdefault("lock", threading.Lock())
        if not lk.acquire(blocking=False):
            return
        try:
            self._sq_tick_now(st, now)
        finally:
            lk.release()

    def _sq_wake(self):
        """Check the squad on the next round now (the Friend Map loop runs it)."""
        try:
            self._fm_state()["wake"].set()
        except Exception:
            pass

    def _sq_tick_now(self, st, now):
        if not self._account_token() or not self._community.url:
            st["in"] = None
            return
        # (It used to ask every 45 s whenever Quantum was open and signed in: the bulk of the server's /v1/squad calls.)
        # Once when Quantum starts (game running or not: your squad mates may be online), once each time the game
        # starts, and when the server says your squad changed (instant updates: api_social). While you're in one and
        # playing, every 2 min as well (a safety net for a server without instant updates).
        game = bool(self._game_on())
        if game != st.get("game"):
            st["game"] = game
            if game and not (st["in"] and now - st["checked"] < SQ_CHECK_EVERY):
                st["recheck"] = True                      # just started: find out once
        if (st.pop("recheck", False) or (st["in"] is None and now - st["checked"] > 60)
                or (game and st["in"] and now - st["checked"] > SQ_CHECK_EVERY)):
            r = self._community.squad(self._account_token(), "", None)
            if r.get("status") == "ok":
                st.update(**{"in": bool(r.get("squad")), "checked": now})
            else:
                st["checked"] = now                       # an older server: ask again later, quietly
        if not st["in"] or not self._game_on() or now - st["sent"] < SQ_SEND_EVERY - 0.2:
            return
        r = self._community.squad(self._account_token(), "stats", {"stats": self._sq_stats()})
        st["sent"] = now
        if r.get("status") == "ok" and r.get("squad") is False:
            st["in"] = False

    def _sq_fast(self):
        """True while the squad page is open or you're in a squad and playing: the loop then runs every 3 s."""
        st = self._sq_st()
        return bool(st["in"] and self._game_on()) or time.time() < st["focus_until"]
