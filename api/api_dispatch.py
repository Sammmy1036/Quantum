"""Api, part of: Services (Market > Services; server: dispatch.py). Medics, towing, refueling, escorts, taxis and rentals from
players who are in the game right now.

A mixin of app.py's Api (class Api(... DispatchMixin ...)): the methods are the Api's, `self` is the one Api.

  - On duty: while Star Citizen runs, a beat every DSP_BEAT s keeps you listed on your server region. Closing the game
    pauses it (off the list at once) and it picks up again when the game is back. It always starts off with Quantum.
  - Requests: what Quantum already knows is filled in from Game.log and telemetry: your in-game name, server, planet,
    ship, and when you're downed who did it and with what. The exact spot goes with the request, and the server only
    hands it to the provider once they've accepted.
  - Updates come through the instant-update channel (api_social._social_wait_loop, kind "dispatch").
"""
import itertools
from qbase import *  # noqa: F401,F403

DSP_BEAT = 45               # s between beats while on duty (the server drops you after 110)
DSP_FRESH = 60              # s: a /showlocation newer than this needs no new one for a request
DSP_POS_EVERY = 5           # s between positions sent while on your way to a client
DSP_DOWN_S = 900            # s after going down that Quantum still offers a medic
DSP_ERR = {"signed_out": "Sign in to your Quantum account first.", "unreachable": "Couldn't reach the Quantum server. Try again in a moment.",
           "unavailable": "The Quantum server doesn't have services on duty yet (dispatch.py).",
           "not_found": "That request isn't there any more.", "requests_limit_reached": "That's a lot in a short time. Wait a little and try again."}
DSP_NAME = {"medical": "Medical", "towing": "Towing", "refuel": "Refueling", "escort": "Escort", "taxi": "Taxi", "rental": "Rental"}


class DispatchMixin:
    _DSP_PATH = re.compile(r"^(mine|providers|reviews|market|desk|desk/delete|job|update|pay|case|rate)(\?[\w=&%.,+\-]*)?$")

    def _dsp_st(self):
        st = self.__dict__.get("_dsps")
        if st is None:
            st = self._dsps = {"want": [], "on": [], "beat": 0, "key": None, "mine": None, "ver": 0, "v": None, "err": None,
                               "wake": threading.Event(), "lock": threading.Lock(), "spot_sent": {}, "loop": False, "asked": 0,
                               "money_used": [], "auto_for": None, "auto_say": False}
        return st

    def _dsp_start(self):
        st = self._dsp_st()
        if not st["loop"]:
            st["loop"] = True
            threading.Thread(target=self._dsp_loop, daemon=True, name="dispatch").start()

    # ---------------------------------------------------------------- what the page calls
    def dispatch(self, path, body=None):
        """GET when body is None, otherwise POST /v1/dispatch/<path>."""
        path = str(path or "")
        if not self._DSP_PATH.match(path):
            return {"ok": False, "error": "Unknown request"}
        r = self._dsp_result(self._community.dispatch(self._account_token(), path, body if body is None else dict(body)))
        if path == "mine" and r["ok"]:
            self._dsp_keep(r, tell=False)
        elif path == "desk/delete" and r["ok"]:
            self.dispatch_auto((body or {}).get("service"), False)
            self._dsp_later()
        elif body is not None:                          # also when it was refused: it may have moved on since
            self._dsp_later()
        return r

    def dispatch_state(self):
        """What the page shows, without asking the server: {ok, signed_in, mine, ver, duty: {want, on, why}, error}."""
        st = self._dsp_st()
        return {"ok": True, "signed_in": bool(self._account_token()), "mine": st["mine"], "ver": st["ver"], "error": st["err"],
                "duty": self._dsp_duty(), "share": self._dsp_share(), "watch": self._dsp_watching(), "auto": self._dsp_auto()}

    def dispatch_duty(self, services):
        """Go on duty for these services (none: off duty)."""
        st = self._dsp_st()
        if services and not self._account_token():
            return {"ok": False, "error": DSP_ERR["signed_out"]}
        st["want"] = [s for s in (services or []) if s in DSP_NAME]
        st.update(auto_for=self._dsp_me() or "any", auto_say=False)      # you decided: nothing changes it until the next start
        r = self._dsp_beat(force=True)
        return {"ok": not r or r["ok"], "error": r and r["error"], "duty": self._dsp_duty()}

    def dispatch_auto(self, service, on):
        """Go on duty for this service by itself each time Quantum starts. Kept on this PC, for this account."""
        me = self._dsp_me()
        if not me or service not in DSP_NAME:
            return {"ok": False, "error": "Sign in first."}
        have = [s for s in self._dsp_auto() if s != service] + ([service] if on else [])
        self._settings["dispatch_auto"] = {**(self._settings.get("dispatch_auto") or {}), str(me): have}
        self._save_settings()
        return {"ok": True, "auto": have}

    def _dsp_me(self):
        return (((self._soc or {}).get("state") or {}).get("me") or {}).get("id")

    def _dsp_auto(self):
        return list((self._settings.get("dispatch_auto") or {}).get(str(self._dsp_me())) or [])

    def _dsp_auto_start(self):
        """Once per start (or sign-in), as soon as your account and services are known: on duty for the ones you set to
        start by themselves. You're still listed only while you're in the game on a server (_dsp_beat)."""
        st, me = self._dsp_st(), self._dsp_me()
        if not me or st["mine"] is None or st["auto_for"] in (me, "any"):
            return
        st["auto_for"] = me
        have = {d["service"] for d in st["mine"].get("desks") or []}
        auto = [s for s in self._dsp_auto() if s in have]
        if auto:
            st.update(want=auto, auto_say=True, ver=st["ver"] + 1)

    def dispatch_context(self):
        """What Quantum can fill in on a request: {name, region, shard, system, body, place, at, approx, ship, down, armistice}."""
        with self._lock:
            tr, spot, where = self._tracker, self._dsp_spot(), self._tracker.where or {}
        reg, down = getattr(tr, "region", None) or (None, None), self._dsp_down()
        sh = self._fm_my_ship() or {}
        arm = getattr(tr, "armistice", None)
        return {"ok": True, "game_on": bool(self._game_on()), "name": tr.player_name or "", "region": reg[0], "shard": reg[1],
                "system": (spot or {}).get("s") or where.get("system") or None, "body": (spot or {}).get("b"),
                "place": (spot or {}).get("place"), "at": (spot or {}).get("at"), "approx": (spot or {}).get("approx"),
                "has_spot": spot is not None, "ship": sh.get("ship"), "down": down, "armistice": bool(arm[0]) if arm else None,
                "locating": self._dsp_locating(), "can_type": bool(getattr(self._sender, "_pending", None)) or os.name == "nt"}

    def dispatch_locate(self, force=False):
        """Type /showlocation for a request, unless there's a fresh reading or one is on its way already."""
        now, st = time.time(), self._dsp_st()
        if not self._game_on():
            return {"ok": False, "error": "Star Citizen isn't running"}
        down = self._dsp_down()
        t = self._player_t if self._player else None
        if not force and t and (now - t < DSP_FRESH or (down and t > down["at"])):
            return {"ok": True, "fresh": True}
        if not self._dsp_locating() and now - st["asked"] > 10:
            st["asked"] = now
            # worded like a death's own send while downed: it then keeps trying through the screen fading (keysender)
            self._sender.request_auto("auto: downed or killed" if down and not down["dead"] else "auto: service request")
        return {"ok": True, "locating": True}

    def dispatch_request(self, service, provider, rev, expect, details, region=""):
        """Send a request to a provider. The page has shown their price and terms, and the player agreed to them."""
        c = self.dispatch_context()
        with self._lock:
            spot = self._dsp_spot()
        body = {"service": service, "provider": provider, "rev": rev, "expect": expect, "agree": True, "details": details or {},
                "region": c["region"] or region or None, "shard": c["shard"], "system": c["system"], "body": c["body"], "name": c["name"]}
        if spot:
            body["spot"] = spot
        r = self._dsp_result(self._community.dispatch(self._account_token(), "request", body))
        if r["ok"] and spot:
            self._dsp_st()["spot_sent"][r["job"]["id"]] = spot["at"]
        self._dsp_later()
        return r

    def dispatch_spot(self, jid):
        """Send your newest position for a request (the button; the loop does the same by itself)."""
        with self._lock:
            spot = self._dsp_spot()
        if not spot:
            return {"ok": False, "error": "Quantum doesn't know where you are yet. Type /showlocation in game chat"}
        return self._dsp_send_spot(jid, spot)

    def dispatch_live(self, jid):
        """The call screen, every few seconds: where the provider is, while they're on their way and share it."""
        return self._dsp_result(self._community.dispatch(self._account_token(), "live", {"id": jid}, timeout=5))

    def dispatch_share(self, on):
        """Provider: let a client see you coming on their map, only while you're on your way to them (on by default)."""
        self._settings["dispatch_share"] = bool(on)
        self._save_settings()
        self._dsp_st()["pos_at"] = 0
        if not on:
            for j in (self._dsp_st()["mine"] or {}).get("jobs") or []:
                if j["role"] == "provider" and j["status"] == "enroute":
                    self._community.dispatch(self._account_token(), "live", {"id": j["id"], "spot": None}, timeout=5)
        return {"ok": True, "share": self._dsp_share()}

    def _dsp_share(self):
        return bool(self._settings.get("dispatch_share", True))

    def _dsp_coming(self):
        """On your way to a client: send where you are every few seconds."""
        st, now = self._dsp_st(), time.time()
        jobs = [j for j in ((st["mine"] or {}).get("jobs") or []) if j["role"] == "provider" and j["status"] == "enroute"]
        if not jobs or not self._dsp_share() or not self._game_on() or now - st.get("pos_at", 0) < DSP_POS_EVERY:
            return
        st["pos_at"] = now
        with self._lock:
            me = self._fm_my_location()
            if not me or not me.get("system"):
                return
            d = self._pos_payload("", me["pos"], me["t"], me["system"])
        d.pop("n", None)
        d["at"] = int(me["t"])
        t = getattr(self, "_tel", None)
        v = ((t.state() if t is not None and t.enabled else {}) or {}).get("vehicle") or {}
        for j in jobs:
            self._community.dispatch(self._account_token(), "live", {"id": j["id"], "spot": d, "speed": v.get("speed")}, timeout=5)

    def dispatch_go(self, jid):
        """Provider: the client's spot as a waypoint, at the end of the route, with the guide pointing at it."""
        j = next((x for x in ((self._dsp_st()["mine"] or {}).get("jobs") or []) if x["id"] == jid), None)
        if not j or j["role"] != "provider" or not j.get("spot"):
            return {"ok": False, "error": "Their position hasn't come in yet"}
        kept = self._settings.setdefault("dispatch_wps", {})
        old = kept.pop(str(jid), None)
        if old:
            self.delete_location(old)                  # they've moved: the old marker goes
        d = {**j["spot"], "n": f"{DSP_NAME[j['service']]}: {j.get('client_name') or j['with']['name']}"[:60]}
        tag = "[qwp1:" + base64.urlsafe_b64encode(json.dumps({k: d[k] for k in ("n", "k", "p", "s", "b") if k in d},
                                                             separators=(",", ":")).encode()).decode().rstrip("=") + "]"
        r = self.save_shared_waypoint(tag, j["with"]["name"])
        if not r.get("ok"):
            return r
        if not r.get("already"):
            kept[str(jid)] = r["name"]
        self.add_stops([r["name"]])
        self.set_guide(r["name"])
        self._save_settings()
        return {"ok": True, "name": r["name"], "system": d["s"]}

    # ---------------------------------------------------------------- live state for the map
    def _dsp_live(self):
        """For get_live: whether you're down (the medic offer), and whether you're on duty."""
        st = self._dsp_st()
        return {"down": self._dsp_down(), "duty": len(st["on"]), "want": len(st["want"]), "ver": st["ver"],
                "region": (getattr(self._tracker, "region", None) or (None,))[0] if self._game_on() else None}

    def _dsp_down(self):
        """{at, dead, by, ship, ship_destroyed, cause} while you're downed or dead and haven't respawned, else None."""
        if not self._game_on():
            return None
        tr = self._tracker
        cur = tr.cur or {}
        log_at = cur.get("at") if cur.get("dead") else None
        at = max([a for a in (log_at, getattr(self, "_tel_death_at", None)) if a], default=None)
        if not at or time.time() - at > DSP_DOWN_S:
            return None
        if max(getattr(self, "_tel_spawn_at", 0) or 0, getattr(tr, "spawned_at", 0) or 0) > at + 1:
            return None
        dead_at = getattr(self, "_tel_dead_at", None)
        c = (cur.get("cause") if log_at and abs(log_at - at) < 90 else None) or {}
        how = ", ".join(str(x) for x in (c.get("weapon"), c.get("damage"), c.get("reason_text")) if x)
        return {"at": at, "dead": bool(log_at or (dead_at and dead_at >= at - 1)), "by": c.get("by"), "ship": c.get("ship"),
                "ship_destroyed": c.get("how") == "ship destroyed", "cause": how or None}

    def _dsp_duty(self):
        st, tr = self._dsp_st(), self._tracker
        why = None if not st["want"] or st["on"] else ("Star Citizen isn't running" if not self._game_on() else
              "Waiting for you to join a server" if not getattr(tr, "region", None) else st["err"] or "Starting")
        return {"want": st["want"], "on": st["on"], "why": why, "since": st.get("since") if st["on"] else None, "region": (getattr(tr, "region", None) or (None,))[0]}

    # ---------------------------------------------------------------- where you are
    def _dsp_spot(self):
        """Your exact spot as the server keeps it (call with _lock held), or None: where you went down when you're down,
        else your last reading or the place the log has you at."""
        down, ds = self._dsp_down(), self._settings.get("death_spot") or {}
        if down and ds.get("pos") and ds.get("system") and abs((ds.get("at") or 0) - down["at"]) < 90:
            pos, t, system, off = ds["pos"], ds.get("t") or ds["at"], ds["system"], ds.get("err_m") if ds.get("approx") else None
            place = None
        else:
            me = self._fm_my_location()
            if not me or not me.get("system"):
                return None
            pos, t, system, place = me["pos"], me["t"], me["system"], me.get("place")
            off = 2000 if me.get("approx") else None              # known from the log, not from a /showlocation
        d = self._pos_payload("", pos, t, system)
        d.pop("n", None)
        d["at"] = int(t)
        if place is None:
            place = self._fm_place_near({"body": d.get("b"), "local": d["p"] if d.get("b") else None, "pos": pos, "t": t, "system": system})
        if place:
            d["place"] = place
        if off:
            d["approx"] = int(off)
        return d

    def _dsp_locating(self):
        return bool(getattr(self._sender, "_pending", None))

    def _dsp_send_spot(self, jid, spot):
        r = self._dsp_result(self._community.dispatch(self._account_token(), "spot", {"id": jid, "spot": spot}))
        if r["ok"]:
            self._dsp_st()["spot_sent"][jid] = spot["at"]
        return r

    # ---------------------------------------------------------------- the loop: beats, newer positions, updates
    def _dsp_loop(self):
        st = self._dsp_st()
        while True:
            st["wake"].wait(3)
            woken = st["wake"].is_set()
            st["wake"].clear()
            try:
                if not self._account_token() or not self._community.url:
                    if st["mine"] is not None or st["want"]:
                        st.update(mine=None, want=[], on=[], v=None, ver=st["ver"] + 1)
                    st.update(auto_for=None, auto_say=False)
                    continue
                self._dsp_auto_start()
                self._dsp_beat()
                if st["auto_say"] and st["on"]:
                    st["auto_say"] = False
                    self._tell("dispatch", "You're on duty", f"{', '.join(DSP_NAME[s] for s in st['on'])}. Players on your server can ask for you.",
                               {"tab": "pm-services", "dsp": "desk"}, key="dsp:auto")
                so = (self._soc.get("state") or {}).get("dispatch") or {}
                if woken or (so and so.get("v") != st["v"]):       # the server said so, or a check-in shows it moved
                    st["v"] = so.get("v")
                    self._dsp_sync()
                self._dsp_money()
                self._dsp_track()
                self._dsp_coming()
                self._dsp_offer(so)
            except Exception:
                watcher_mod.log_error("services")

    def _dsp_later(self):
        self._dsp_st()["wake"].set()

    def _dsp_beat(self, force=False):
        """On duty: tell the server every DSP_BEAT s, and at once when something changes (your server, the services)."""
        st, now, tr = self._dsp_st(), time.time(), self._tracker
        with st["lock"]:
            reg = getattr(tr, "region", None) if self._game_on() else None
            want = st["want"] if reg else []
            if not want and not st["on"] and not force:
                return None
            key = (tuple(want), reg and reg[:2])
            if key == st["key"] and not force and now - st["beat"] < DSP_BEAT:
                return None
            body = {"services": want}
            if want:
                body.update(region=reg[0], shard=reg[1], system=(tr.where or {}).get("system") or self._player_sys,
                            ship=(self._fm_my_ship() or {}).get("ship"), name=tr.player_name)
            elif force and not st["on"]:
                st["ver"] += 1
                return None                                  # nothing to take back: you weren't listed
            r = self._dsp_result(self._community.dispatch(self._account_token(), "duty", body))
            was = st["on"]
            if r["ok"]:
                st.update(beat=now, key=key, on=r.get("duty") or [], err=None)
            else:
                st.update(beat=now - DSP_BEAT + 10, key=key, err=r["error"], on=[] if r.get("status") in ("suspended", "no_region", "paused") else was)
                if r.get("status") == "paused":              # not allowed to offer services right now: don't keep asking
                    st["want"] = []
            if bool(st["on"]) != bool(was):
                st["since"] = now if st["on"] else None
            if st["on"] != was or not r["ok"]:
                st["ver"] += 1
            return r

    def _dsp_track(self):
        """A newer /showlocation while your request is open goes to the provider by itself, and one the server has lost
        (it keeps them in memory only) is sent again."""
        st = self._dsp_st()
        jobs = [j for j in ((st["mine"] or {}).get("jobs") or []) if j["role"] == "client" and j["service"] in ("medical", "towing", "refuel", "taxi")]
        if not jobs or not self._game_on():
            return
        with self._lock:
            spot = self._dsp_spot()
        for j in jobs if spot else []:
            sent = st["spot_sent"].get(j["id"])
            if not j.get("has_spot") and sent is not None or spot["at"] > (sent or 0) + 5:
                j["has_spot"] = True
                self._dsp_send_spot(j["id"], spot)

    # ---------------------------------------------------------------- was the bill paid? Your aUEC balance knows
    def _dsp_watching(self):
        """Can Quantum see your balance right now (the game's telemetry)?"""
        return bool(self._settings.get("telemetry_on", True) and self._game_on() and (self._sess.s or {}).get("balance") is not None)

    @staticmethod
    def _dsp_match(changes, due, fee=0.0):
        """The balance changes that make up a bill: one of exactly that amount, else up to 6 that add up to it (a big bill sent in
        parts). fee: how much more may have left a payer's balance than what arrived. [] when none do."""
        top = due + int(due * fee)
        one = next((c for c in changes if due <= c[1] <= top), None)
        if one:
            return [one]
        small = [c for c in changes if c[1] < due][-12:]
        for n in range(2, 7):
            for got in itertools.combinations(small, n):
                if due <= sum(c[1] for c in got) <= top:
                    return list(got)
        return []

    def _dsp_money(self):
        """An open bill, and your balance changed by exactly that much since the job began: the server is told, and the job
        closes for both. Money from contracts, sales and refunds is left out, and no change is used for two bills."""
        st, mine = self._dsp_st(), self._dsp_st()["mine"] or {}
        jobs = [j for j in [*(mine.get("jobs") or []), *(mine.get("past") or [])] if (j.get("pay") or {}).get("state") == "due" and j.get("accepted")]
        if not jobs:
            return
        with self._sess.lock:
            log = [dict(e) for e in self._sess.log[-200:]]
        used = st["money_used"] or list(self._settings.get("dispatch_used") or [])
        jobs.sort(key=lambda j: (not j["pay"].get("sent"), j["pay"]["at"]))
        for j in jobs:
            pay, due = j["pay"], j["pay"]["due"]
            pro = j["role"] == "provider"
            if not pro and (pay.get("sent_seen") or j["status"] not in ("billed", "accepted", "onscene", "unpaid")):
                continue
            twins = [x for x in jobs if x is not j and x["role"] == j["role"] and x["pay"]["due"] == due]
            if pro and twins and not pay.get("sent"):        # two bills of the same amount: wait until one says it's paid
                continue
            ch = [(e["t"], abs(int(e["delta"]))) for e in log if e.get("delta") and e["t"] not in used and e.get("kind") == ("in" if pro else "out")
                  and not (pro and (e.get("src") or e.get("sold"))) and e["t"] >= (j["accepted"] if pro else pay["at"]) - 5]
            got = self._dsp_match(ch, due, 0.0 if pro else 0.01)
            if not got:
                continue
            r = self._dsp_result(self._community.dispatch(self._account_token(), "pay", {"id": j["id"], "do": "got" if pro else "sent", "seen": True}))
            if r["ok"] or r.get("status") == "moved_on":
                used = [*used, *(c[0] for c in got)][-100:]
                st["money_used"] = self._settings["dispatch_used"] = used
                self._save_settings()
                pay["state" if pro else "sent_seen"] = "paid" if pro else True
                if r["ok"] and pro:
                    self._tell("dispatch", f"{j['with']['name']} paid you", f"{due:,} aUEC arrived.", {"tab": "pm-services", "dsp": "desk", "job": j["id"]}, key=f"dsp:{j['id']}")
                self._dsp_later()

    def _dsp_offer(self, so):
        """You went down and a medic is on duty on your server: say so in Windows, once (the page shows its own card)."""
        st, down = self._dsp_st(), self._dsp_down()
        if not down or st.get("offered") == down["at"]:
            return
        reg = (getattr(self._tracker, "region", None) or (None,))[0]
        n = ((so.get("avail") or {}).get(reg) or {}).get("medical") or 0
        if not n or any(j["service"] == "medical" and j["role"] == "client" for j in (st["mine"] or {}).get("jobs") or []):
            return
        st["offered"] = down["at"]
        self._tell("dispatch", "You're down", f"{'1 medic is' if n == 1 else f'{n} medics are'} on duty on your server. Open Quantum to request one.",
                   {"tab": "pm-services", "dsp": "get"}, key="dsp:down")

    def _dsp_sync(self):
        r = self._dsp_result(self._community.dispatch(self._account_token(), "mine"))
        st = self._dsp_st()
        if r["ok"]:
            self._dsp_keep(r, tell=True)
        elif r["error"] != st["err"]:
            st.update(err=r["error"], ver=st["ver"] + 1)

    def _dsp_keep(self, r, tell):
        st = self._dsp_st()
        old = {j["id"]: (j["status"], len(j.get("log") or [])) for j in [*((st["mine"] or {}).get("jobs") or []), *((st["mine"] or {}).get("past") or [])]}
        first, st["mine"] = st["mine"] is None, r
        st.update(err=None, ver=st["ver"] + 1)
        for j in [*r["jobs"], *r["past"][:5]]:
            if old.get(j["id"]) != (j["status"], len(j.get("log") or [])) and (tell or j["status"] in ("requested", "quoted")) and not (first and j["ended"]):
                try:
                    self._dsp_tell(j)
                except Exception:
                    watcher_mod.log_error("service notification")
        live, kept = {str(j["id"]) for j in r["jobs"]}, self._settings.get("dispatch_wps") or {}
        for jid in [k for k in kept if k not in live]:          # the job's over: its waypoint goes too
            self.delete_location(kept.pop(jid))
            self._save_settings()

    def _dsp_tell(self, j):
        """A Windows notification (and a line in the bell) when the other side did something."""
        last = (j.get("log") or [{}])[-1]
        if last.get("by") == j["role"]:
            return
        who, svc, st = j["with"]["name"], DSP_NAME[j["service"]], j["status"]
        if len(j["log"]) > 1 and j["log"][-2]["s"] == last["s"]:      # the client changed something (hostiles, condition)
            by = who if last.get("by") else "Quantum Services"
            self._tell("dispatch", by, last["t"], {"tab": "pm-services", "dsp": "call" if not j["ended"] else "desk" if j["role"] == "provider" else "get", "job": j["id"]},
                       key=f"dsp:{j['id']}", note=f"{by}: {last['t']}.")
            return
        eta = f" About {max(1, round((j['eta'] - time.time()) / 60))} min away." if j.get("eta") and j["eta"] > time.time() else ""
        if j["role"] == "provider":
            d = j["details"]
            risk = {"present": " Hostiles nearby.", "none": " No hostiles."}.get(d.get("hostiles"), "")
            text = {"requested": (f"{svc} request from {who}", f"{j['body'] or j['system'] or 'Location not known yet'}.{risk}"
                                  + (" You offer it for free." if j["unit"] == "free" else f" {j['est']:,} aUEC." if j["est"] is not None else " Asks for a quote.")),
                    "accepted": (f"{who} agreed to your price", "Open Quantum to route to them."),
                    "cancelled": (f"{who} called it off", last.get("t") or ""), "completed": (f"Your job with {who} is closed", f"{last.get('t') or ''}. You can rate them now."),
                    "unpaid": (f"{who} didn't pay", "It counts against them. If they pay later, confirm it on the job."), "voided": (f"Your job with {who} is closed", last.get("t") or ""),
                    "expired": (f"The request from {who} ran out", last.get("t") or "")}.get(st)
        else:
            text = {"quoted": (f"{who} asks {j['est'] or 0:,} aUEC", "Agree or turn it down in Quantum."),
                    "accepted": (f"{who} accepted your {svc.lower()} request", (eta or " They're getting ready.").strip()),
                    "enroute": (f"{who} is on the way", eta.strip()),
                    "onscene": (f"{who} handed over the ship" if j["service"] == "rental" else f"{who} has arrived", ""),
                    "aboard": (f"{who} has your ship in tow" if j["service"] == "towing" else f"{who} has you on board", ""),
                    "completed": (f"{svc} finished", f"Rate {who} in Quantum."), "billed": (f"{who} sent you the bill", f"{(j.get('pay') or {}).get('due') or 0:,} aUEC. Pay it in game and the job closes."),
                    "unpaid": ("A bill counts as not paid", f"Services are paused for you. Pay {who} and ask them to confirm it."), "voided": (f"Your job with {who} is closed", last.get("t") or ""),
                    "declined": (f"{who} can't take it", "Your request is still filled in. Pick someone else."),
                    "cancelled": (f"{who} called it off", last.get("t") or ""),
                    "expired": ("Nobody answered in time", "Your request is still filled in. Pick someone else.")}.get(st)
        if text:
            self._tell("dispatch", text[0], text[1] or text[0], {"tab": "pm-services", "dsp": "call" if not j["ended"] else "desk" if j["role"] == "provider" else "get", "job": j["id"]},
                       key=f"dsp:{j['id']}", note=f"{text[0]}. {text[1]}".strip(". ") + ".")

    def _dsp_result(self, r):
        ok = r.get("status") == "ok"
        return {**r, "ok": ok, "signed_in": bool(self._account_token()),
                "error": None if ok else (r.get("message") or DSP_ERR.get(r.get("status"), "Something went wrong. Try again."))}

    def _dsp_bye(self):
        """Closing Quantum or signing out: off duty now, not in two minutes."""
        st = self._dsp_st()
        if st["on"] and self._account_token():
            self._community.dispatch(self._account_token(), "duty", {"services": []}, timeout=3)
        st.update(want=[], on=[], since=None)
