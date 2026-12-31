"""Api, part of: Social (friends and messages), the player marketplace and orgs. The server side is social.py, market.py and orgs.py.

A mixin of app.py's Api (class Api(... SocialMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py."""
from qbase import *  # noqa: F401,F403


WP_TOKEN = re.compile(r"\[qwp1:([A-Za-z0-9_-]{8,1800})\]")


class SocialMixin:
    # ------------------------------------------------------------ social: friends and messages
    # Signed in to a Quantum account, the app checks in with the server (GET /v1/social/state) every SO_IDLE s
    # (45; was 20), or every 4 s while the Social section is open. That check-in is also what shows you online to
    # your friends, so the server's online window has to be longer than SO_IDLE (with room for one missed check-in).
    SO_IDLE = 45
    def _social_bye(self):
        """Closing Quantum or signing out: tell the server you've gone, so friends and your org see you offline
        straight away (otherwise you stay "online" until the server's window after your last check-in runs out)."""
        if not self._account_token():
            return
        try:
            self._dsp_bye()                              # off duty (api_dispatch.py)
        except Exception:
            pass
        try:
            self._social_call("status", {"bye": True}, timeout=3)
        except Exception:
            pass

    def _social_call(self, path, body=None, timeout=10):
        return self._community.social(self._account_token(), path, body, timeout)

    def _social_loop(self):
        so = self._soc
        while True:
            fast = time.time() < so["focus_until"]
            try:
                if self._account_token() and self._community.url:
                    self._social_tick()
                elif so["state"] is not None:
                    so.update(state=None, top=None)
            except Exception:
                watcher_mod.log_error("social")
            # With instant updates working (_social_wait_loop) nothing needs the 4 s checks while Social is open: the
            # server says the moment anything's new. The 45 s check-in stays: it's what shows you online to friends.
            # Starting or quitting Star Citizen checks in at once (looked at every 3 s, locally), so friends see you
            # "In Star Citizen" (and your Friend Map starts) within a few seconds rather than at the next check-in.
            end = time.time() + (4 if fast and not so.get("live") else self.SO_IDLE)
            while time.time() < end:
                if so["wake"].wait(min(3, max(0.1, end - time.time()))):
                    break
                try:
                    if so["playing"] is not None and self._account_token() and \
                            (bool(self._game_on()) if os.name == "nt" else False) != so["playing"]:
                        break
                except Exception:
                    pass
            so["wake"].clear()

    # ---- instant updates: the server holds GET /v1/social/wait open (up to 50 s) and answers the moment a message,
    # org notice, squad invite or friend request is there for you; the check-in above then runs straight away, so it
    # shows in Quantum within a second or two. An older server without /wait: back to the 45 s check-ins.
    WAIT_HOLD_S = 50                                         # (the server may hold it for less: SOCIAL_WAIT_S)

    def _social_wait_loop(self):
        so, v, fails = self._soc, None, 0
        time.sleep(5)                                        # after sign-in and the first check-in
        while True:
            tok = self._account_token()
            if not tok or not self._community.url:
                so["live"], v = False, None
                time.sleep(5)
                continue
            t0 = time.time()
            q = f"wait?t={self.WAIT_HOLD_S}" + (f"&v={v}" if v is not None else "")
            r = self._community.social(tok, q, None, timeout=self.WAIT_HOLD_S + 15)
            st = r.get("status")
            if st == "ok" and not r.get("off"):
                fails = 0
                so["live"] = True
                if r.get("changed"):
                    kinds = set(r.get("kinds") or ["msg"])
                    if "squad" in kinds:                     # someone joined or left your squad, an invite...: the
                        so["sq_ver"] = so.get("sq_ver", 0) + 1   # page reloads it now (social_get carries sq_ver)
                        so["ver"] = so.get("ver", 0) + 1
                        try:
                            self._sq_st()["recheck"] = True  # and the app finds out whether you're still in one
                            self._sq_wake()
                        except Exception:
                            pass
                    if "dispatch" in kinds:                  # a service request, or one of yours moved on (api_dispatch)
                        self._dsp_later()
                    if kinds & {"msg", "friend", "loc", "presence"}:
                        if kinds & {"loc", "presence"}:      # someone started or stopped sharing their location with
                            # you, or a friend came online / went away / offline / started playing: check in now (the
                            # friends list, loc_n), then the Friend Map at once: it starts or stops sharing yours and
                            # fetches theirs
                            try:
                                self._social_tick()
                                fm = self._fm_state()
                                fm["got_at"] = 0
                                fm["wake"].set()
                            except Exception:
                                watcher_mod.log_error("social")
                        else:
                            so["wake"].set()                 # check in now: the new message / request / invite
                v = r.get("v")
                if time.time() - t0 < 1 and not r.get("changed"):
                    time.sleep(1 if v is not None else 0)    # (the first call answers at once; never spin on a fast "no")
                continue
            so["live"] = False
            if st == "ok":                                   # switched off on the server
                time.sleep(120)
            elif st in ("http_404", "not_found", "unavailable"):
                time.sleep(600)                              # a server without instant updates yet
            elif st == "signed_out":
                v = None
                time.sleep(10)
            else:                                            # unreachable, rate-limited...: back off, then try again
                fails += 1
                time.sleep(min(60, 2 ** min(fails, 6)))

    def _social_tick(self):
        with self._soc["lock"]:                  # one check-in at a time, so nothing is notified twice
            self._social_tick_locked()

    def _social_tick_locked(self):
        so = self._soc
        playing = bool(self._game_on()) if os.name == "nt" else False
        if playing != so["playing"]:            # friends see "In Star Citizen" while the game runs
            want = self._settings.get("social_status") or "online"
            if self._social_call("status", {"status": want, "playing": playing}).get("status") == "ok":
                so["playing"] = playing
        r = self._social_call("state" + (f"?since={so['top']}" if so["top"] is not None else "?since=0"))
        st = r.get("status")
        if st != "ok":
            so["err"] = st
            if st in ("signed_out", "unavailable"):
                so["state"] = {"status": st}
            return
        so["err"] = None
        for m in r.get("new") or []:
            f = next((x for x in [*(r.get("friends") or []), *(r.get("chats") or [])] if x["id"] == m["sender"]), None)
            so["notes"].append({"id": m["id"], "from": m["sender"], "name": f["name"] if f else "A friend",
                                "body": WP_TOKEN.sub("", m["body"]).strip()[:140], "avatar": f.get("avatar") if f else None,
                                "summary": m.get("summary")})      # an org card's own line (server: social.card_out)
            try:
                self._tell_message(m, f["name"] if f else "A friend", WP_TOKEN.sub("", m["body"]).strip()[:200])
            except Exception:
                watcher_mod.log_error("message notification")
        told = []
        try:
            told = self._market_alert_notes(r)             # players listing something you have a price alert for (Market)
            so["notes"] += told
        except Exception:
            watcher_mod.log_error("market alerts")
        try:                                               # players selling something on your wish list (told once, not twice)
            had = {t["listing"] for t in told}
            so["notes"] += [n for n in self._wish_market_notes(r, had) if n["listing"] not in had]
        except Exception:
            watcher_mod.log_error("wish market")
        try:
            so["notes"] += self._market_expiry_notes(r)    # your own listings about to run out
        except Exception:
            watcher_mod.log_error("market expiry")
        try:
            so["notes"] += self._inv_from_market(r)        # finished trades: off or into your inventory
        except Exception:
            watcher_mod.log_error("market inventory")
        so["notes"] = so["notes"][-20:]
        so["top"] = max(r.get("top") or 0, so["top"] or 0)
        known = {x["id"] for x in (so["state"] or {}).get("incoming") or []}
        for q in r.get("incoming") or []:
            if so["state"] is not None and q["id"] not in known:
                so["notes"].append({**q, "request": True, "from": q["id"]})      # the whole card: ship, orgs, mutual friends
                self._tell("friends", "Friend request", f"{q.get('name') or 'Someone'} wants to be your friend", {"tab": "friends"},
                           quiet_here=True)
        so["state"] = r
        so["ver"] = so.get("ver", 0) + 1                # (the page asks every second: only a new version is sent whole)

    def _social_badge(self):
        s = self._soc["state"] or {}
        return {"unread": s.get("unread") or 0, "requests": len(s.get("incoming") or []), "market": s.get("market_todo") or 0,
                "online": sum(1 for f in s.get("friends") or [] if f.get("online"))} if s.get("status") == "ok" else None

    def social_get(self, focus=True, since=None, here=None):
        """Friends, requests and anything new since last time (shown as notifications once). since: the version the
        page already has; when nothing's changed it gets {same: true} only (the page asks every second)."""
        so = self._soc
        if here is not None:                             # is Quantum the window you're in: the open chat's id, True or False
            self._page_at = (here, time.time() + 5)
        if focus:
            fresh = time.time() >= so["focus_until"]
            so["focus_until"] = time.time() + 30
            if fresh and not so.get("live"):
                so["wake"].set()
        if not self._account_token():
            return {"ok": True, "signed_in": False}
        ver = so.get("ver", 0)
        if since is not None and since == ver and not so["notes"]:
            return {"ok": True, "signed_in": True, "same": True, "ver": ver}
        notes, so["notes"] = so["notes"], []
        return {"ok": True, "signed_in": True, "state": so["state"], "error": so["err"], "notes": notes, "ver": ver,
                "sq_ver": so.get("sq_ver", 0), "live": bool(so.get("live")),
                "my_status": self._settings.get("social_status") or "online"}

    def social_refresh(self):
        self._soc["focus_until"] = time.time() + 30
        try:
            self._social_tick()
        except Exception:
            watcher_mod.log_error("social")
        return self.social_get(False)

    # ------------------------------------------------------------ marketplace (server: market.py)
    _PM_PATH = re.compile(r"^(browse|listing|mine|escrow|create|update|close|renew|delete|remove|contact|buy|trade|rate|report|reviews|"
                          r"escrow/apply|escrow/decide|escrow/appoint|escrow/remove|alerts|alerts/save|alerts/delete|demand)(\?[\w=&%.,+\-]*)?$")
    _PM_ERR = {"signed_out": "Sign in to your Quantum account first.", "unreachable": "Couldn't reach the Quantum server. Try again in a moment.",
               "unavailable": "The Quantum server isn't running the marketplace yet (market.py), so nothing can be listed or bought.", "forbidden": "Only the Quantum owner can do that.",
               "not_found": "That isn't there any more.", "requests_limit_reached": "That's a lot in a short time. Wait a little and try again."}

    def pm(self, path, body=None):
        """The marketplace: GET when body is None, otherwise POST. Path as in market.py, e.g. "browse?kind=item"."""
        path = str(path or "")
        if not self._PM_PATH.match(path):
            return {"ok": False, "error": "Unknown request"}
        r = self._community.market(self._account_token(), path, body if body is None else dict(body), timeout=40 if body and body.get("photo") else 15)
        ok = r.get("status") == "ok"
        if ok and path.split("?")[0] == "mine":
            self._org_in = bool(r.get("orgs"))            # the Friend Map uses this (api_friendmap._fm_anyone)
        if ok and body is not None:
            self._org_in = None                           # joined, left or created one: found out again when needed
            threading.Thread(target=self._social_tick, daemon=True).start()      # trade badges and chat messages
        return {**r, "ok": ok, "signed_in": bool(self._account_token()),
                "error": None if ok else (r.get("message") or self._PM_ERR.get(r.get("status"), "Something went wrong. Try again."))}

    # ------------------------------------------------------------ orgs (server: orgs.py)
    _ORG_PATH = re.compile(r"^(mine|browse|org|create|update|delete|transfer|invite|invite/respond|invite/cancel|request|"
                           r"request/respond|member/rank|member/remove|leave|rank/save|rank/delete|rank/move|event/save|"
                           r"event/delete|rsvp|claim|claim/check|claim/cancel|slot/take|slot/leave|slot/assign|slot/unassign|banner|"
                           r"fleet|fleet/register|fleet/unregister|fleet/ship|fleet/assign|fleet/group/save|fleet/group/delete|"
                           r"fleet/group/lead|fleet/loan|fleet/return|fleet/rules|fleet/request|fleet/request/respond|fleet/request/cancel|live|"
                           r"rank/progress|rank/signoff|rank/promote|event/attend|"
                           r"bank|bank/deposit|bank/spend|bank/withdraw|bank/decide|bank/cancel|bank/void|bank/entry/edit|bank/entry/delete|bank/item/add|bank/item/edit|bank/item/remove|"
                           r"bank/item/move|bank/item/out|bank/item/request|bank/goal/save|bank/goal/close|bank/goal/delete|"
                           r"bank/pledge|bank/treasurer|bank/rules)(\?[\w=&%.,+\-]*)?$")

    def org(self, path, body=None):
        """Orgs: GET when body is None, otherwise POST. Path as in orgs.py, e.g. "org?id=3"."""
        path = str(path or "")
        if not self._ORG_PATH.match(path):
            return {"ok": False, "error": "Unknown request"}
        if path.startswith("live") and hasattr(self, "_fm_state"):
            self._fm_state()["org_focus_until"] = time.time() + 15    # an org page is open: send your ship/location every 3 s
        r = self._community.orgs(self._account_token(), path, body if body is None else dict(body),
                                 timeout=60 if body and (body.get("logo") or body.get("banner")) else 15)
        ok = r.get("status") == "ok"
        if ok and path.split("?")[0] == "mine":
            self._org_in = bool(r.get("orgs"))            # the Friend Map uses this (api_friendmap._fm_anyone)
        if ok and body is not None:
            self._org_in = None                           # joined, left or created one: found out again when needed
            threading.Thread(target=self._social_tick, daemon=True).start()
        err = {"signed_out": "Sign in to your Quantum account first.", "unreachable": "Couldn't reach the Quantum server. Try again in a moment.",
               "unavailable": "The Quantum server isn't running orgs yet (orgs.py).", "forbidden": "Your rank can't do that.",
               "not_found": "That isn't there any more.", "requests_limit_reached": "That's a lot in a short time. Wait a little and try again."}
        return {**r, "ok": ok, "signed_in": bool(self._account_token()),
                "error": None if ok else (r.get("message") or err.get(r.get("status"), "Something went wrong. Try again."))}

    _SOCIAL_ERR = {"unreachable": "Couldn't reach the Quantum server. Try again in a moment.",
                   "requests_limit_reached": "That's a lot in a short time. Wait a little and try again.",
                   "signed_out": "Sign in to your Quantum account first.",
                   "not_friends": "You can only message friends.", "too_long": "That message is too long (2,000 characters at most).",
                   "too_many_friends": "You've reached the friend limit.",
                   "too_many_pending": "You have a lot of friend requests waiting. Cancel some first.",
                   "not_found": "That person isn't on Quantum any more.", "unavailable": "The Quantum server doesn't have friends and messages yet."}

    def _social_result(self, r, refresh=True):
        ok = r.get("status") == "ok"
        if ok and refresh:
            threading.Thread(target=self._social_tick, daemon=True).start()
        return {**r, "ok": ok, "error": None if ok else self._SOCIAL_ERR.get(r.get("status")) or r.get("message") or "Something went wrong. Try again."}

    def social_search(self, q):
        return self._social_result(self._social_call("search?q=" + urllib.parse.quote(str(q or "")[:40])), refresh=False)

    def social_request(self, member_id):
        return self._social_result(self._social_call("request", {"id": member_id}))

    def social_respond(self, member_id, accept):
        return self._social_result(self._social_call("respond", {"id": member_id, "accept": bool(accept)}))

    def social_remove(self, member_id):
        return self._social_result(self._social_call("remove", {"id": member_id}))

    def social_block(self, member_id, block=True):
        return self._social_result(self._social_call("block" if block else "unblock", {"id": member_id}))

    def social_blocked(self):
        return self._social_result(self._social_call("blocked"), refresh=False)

    def social_profile(self, who):
        """Someone's profile (their id or @username), as you may see it."""
        return self._social_result(self._social_call("profile?id=" + urllib.parse.quote(str(who or "")[:40])), refresh=False)

    def social_profile_publish(self, data):
        """Publish what your profile shows other people. The page builds it from your Profile choices: the ships and
        loadouts you chose (already in order), how to show your orgs and listings, and who may see it."""
        if not isinstance(data, dict):
            return {"ok": False, "error": "Nothing to publish"}
        # each ship shown gets its loadouts (what's fitted in every slot), so people can look at them from your card
        for x in data.get("ships") or []:
            if isinstance(x, dict) and x.get("uid"):
                try:
                    x["loadouts"] = self._profile_loadouts(x.pop("uid"))
                except Exception:
                    x.pop("uid", None)
        return self._social_result(self._social_call("profile", data, timeout=20), refresh=False)

    PROFILE_LOADOUTS, PROFILE_PARTS = 5, 60

    def _profile_loadouts(self, uid):
        """One ship's loadouts for your profile, kept small: name, paint, module, and each slot's part (the one
        fitted, else the stock one) with whether you swapped it, plus a few of the ship's numbers."""
        f = next((x for x in self._settings.get("fleet") or [] if x.get("uid") == uid), None)
        if not f:
            return []
        f = json.loads(json.dumps(f, default=str))                 # a copy: My Fleet isn't touched
        self._loadouts(f)
        out = []
        for lo in f["loadouts"][:self.PROFILE_LOADOUTS]:
            c = json.loads(json.dumps(f, default=str))
            c["active_loadout"] = lo["id"]
            try:
                r = self.fleet_loadout(uid, _ship=c)
            except Exception:
                r = {}
            parts = []
            for sl in (r.get("slots") or []) if r.get("ok") else []:
                stock = (sl.get("stock") or {}).get("name") if isinstance(sl.get("stock"), dict) else None
                name = sl.get("fitted") or stock
                if not name:
                    continue
                parts.append({"slot": sl.get("label") or sl.get("type") or "", "type": sl.get("type") or "", "size": sl.get("size"),
                              "name": name, "swapped": bool(sl.get("fitted") and (sl.get("fitted") or "").lower() != (stock or "").lower())})
            if not parts:                                           # no wiki loadout: at least the parts swapped in
                parts = [{"slot": p.split("/")[-1], "type": "", "size": None, "name": (x.get("name") if isinstance(x, dict) else x), "swapped": True}
                         for p, x in (lo.get("loadout") or {}).items() if (x.get("name") if isinstance(x, dict) else x)]
            st = r.get("stats") or {}
            keep = ("dps", "missile_dmg", "shield", "shield_regen", "hull", "scm", "max", "qt_speed", "qt_range", "em", "ir")   # (SHIP_STATS in trade.js)
            out.append({"name": lo.get("name") or "Loadout", "primary": lo.get("id") == f.get("primary_loadout"),
                        "livery": (lo.get("livery") or {}).get("name"), "parts": parts[:self.PROFILE_PARTS],
                        "stats": {k: st[k] for k in keep if isinstance(st.get(k), (int, float)) and not isinstance(st.get(k), bool)}})
        return out

    def social_messages(self, member_id, before=None):
        q = f"messages?with={urllib.parse.quote(str(member_id or ''))}" + (f"&before={int(before)}" if before else "")
        r = self._social_result(self._social_call(q), refresh=False)
        s = self._soc["state"] or {}
        for f in s.get("friends") or []:              # opening it read them: drop the badge now, not at the next check-in
            if r["ok"] and f["id"] == str(member_id) and f.get("unread"):
                s["unread"] = max(0, (s.get("unread") or 0) - f["unread"])
                f["unread"] = 0
        return r

    def social_send(self, member_id, body, card=None):
        b = {"to": member_id, "body": str(body or "")[:2000]}
        if isinstance(card, dict):
            b["card"] = card                     # something shared as a card (server: social.SHARE_CHECKS)
        return self._social_result(self._social_call("send", b), refresh=False)

    def social_typing(self, member_id):
        """You're typing to them: they see "… is typing" for a few seconds."""
        try:
            self._social_call("typing", {"to": member_id}, timeout=4)
        except Exception:
            pass
        return {"ok": True}

    def social_peek(self, member_id):
        """An open chat, checked every second or two: {ok, typing, last (newest message id), seen (when they last read yours)}."""
        r = self._social_call(f"peek?with={urllib.parse.quote(str(member_id or ''))}", timeout=4)
        if r.get("status") != "ok":
            return {"ok": False}
        return {"ok": True, "typing": bool(r.get("typing")), "last": r.get("last"), "seen": r.get("seen")}

    # ---- loadouts shared in messages: the whole loadout travels in the card, so the friend can add it to their own
    def share_gear_payload(self, lid):
        lo = next((x for x in self._settings.get("gear_loadouts") or [] if x.get("id") == lid), None)
        if not lo:
            return {"ok": False, "error": "That loadout isn't on this PC any more"}
        keep = ("name", "scenario", "notes", "slots", "consumables")
        return {"ok": True, "data": {k: lo.get(k) for k in keep if lo.get(k) is not None}}

    def share_gear_import(self, data, sender=""):
        """A gear loadout from a message, added to yours as a new one (never replacing any)."""
        if not isinstance(data, dict) or not data.get("name"):
            return {"ok": False, "error": "That loadout couldn't be read"}
        names = {x.get("name", "").lower() for x in self._settings.get("gear_loadouts") or []}
        name = str(data["name"])[:46]
        if name.lower() in names:
            name = f"{name} ({str(sender or 'shared')[:12]})"
        lo = {**{k: data.get(k) for k in ("scenario", "notes", "slots", "consumables")}, "name": name, "id": None, "main": False}
        r = self.gear_loadout_save(lo)
        return {"ok": r.get("ok"), "error": r.get("error"), "name": name}

    def share_ship_payload(self, uid, lid):
        """One of your ships' loadouts, to share: what it looks like (parts, a few numbers) and the loadout itself."""
        f = self._ship(uid) if hasattr(self, "_ship") else None
        if not f:
            return {"ok": False, "error": "That ship isn't in your fleet"}
        lo = self._loadout_of(f, lid) or self._loadout_of(f)
        shown = next((x for x in self._profile_loadouts(uid) if x.get("name") == lo.get("name")), None) or {}
        raw = {k: lo.get(k) for k in ("loadout", "power", "livery", "module") if lo.get(k)}
        return {"ok": True, "data": {"name": lo.get("name") or "Loadout", "ship": f.get("full") or f.get("name"), "short": f.get("name"),
                                     "maker": f.get("maker"), "photo": f.get("photo") if str(f.get("photo") or "").startswith("https://") else None,
                                     "parts": (shown.get("parts") or [])[:60], "stats": shown.get("stats") or {}, "livery": shown.get("livery"),
                                     "raw": raw}}

    def share_ship_import(self, data, sender=""):
        """A ship loadout from a message, added as a new loadout on your own ship of the same model."""
        if not isinstance(data, dict) or not isinstance(data.get("raw"), dict):
            return {"ok": False, "error": "That loadout couldn't be read"}
        norm = lambda x: re.sub(r"[^a-z0-9]+", " ", str(x or "").lower()).strip()
        want = {norm(data.get("ship")), norm(data.get("short"))} - {""}
        mine = [f for f in self._fleet() if {norm(f.get("full")), norm(f.get("name"))} & want]
        if not mine:
            return {"ok": False, "error": f"You don't have a {data.get('ship') or 'ship like that'} in My Fleet"}
        f = mine[0]
        L = self._loadouts(f)
        if len(L) >= self.MAX_LOADOUTS:
            return {"ok": False, "error": f"Your {f.get('name')} already has {self.MAX_LOADOUTS} loadouts. Delete one first."}
        name = " ".join(str(data.get("name") or "Shared").split())[:30]
        if any(x["name"].lower() == name.lower() for x in L):
            name = f"{name} ({str(sender or 'shared')[:8]})"
        n = 1
        while f"l{n}" in {x["id"] for x in L}:
            n += 1
        raw = data["raw"]
        L.append({"id": f"l{n}", "name": name, "loadout": raw.get("loadout") if isinstance(raw.get("loadout"), dict) else {},
                  "power": raw.get("power") if isinstance(raw.get("power"), dict) else {},
                  **({"livery": raw["livery"]} if isinstance(raw.get("livery"), dict) else {}),
                  **({"module": raw["module"]} if raw.get("module") else {})})
        self._loadouts(f)
        self._save_settings()
        return {"ok": True, "ship": f.get("name"), "uid": f.get("uid"), "name": name}

    # ---- sharing waypoints in messages
    # A shared waypoint travels inside an ordinary message: a readable line first (what the website and older
    # Quantum versions show), then a short [qwp1:...] tag holding the waypoint itself, which Quantum turns into a
    # card with Save. Nothing on the server has to know about it.
    def _wp_payload(self, name):
        L = self._db.locations.get(name)
        if not L:
            return None
        d = {"n": L.name[:60], "k": L.kind, "p": [round(float(x), 1) for x in L.pos], "s": L.system}
        if L.body:
            d["b"] = L.body
        if L.pad and L.pad != "unknown":
            d["pad"] = L.pad
        if L.notes:
            d["no"] = L.notes[:200]
        return d

    def share_waypoint(self, name, to, note=""):
        """Send your waypoint `name` to one friend or several (member ids) as a message, with an optional note."""
        d = self._wp_payload(name)
        if not d:
            return {"ok": False, "error": "That waypoint isn't there any more"}
        ids = [str(x) for x in (to if isinstance(to, (list, tuple)) else [to]) if x][:25]
        if not ids:
            return {"ok": False, "error": "Pick at least one friend"}
        where = d.get("b") or f"space, {d['s']}"
        tag = "[qwp1:" + base64.urlsafe_b64encode(json.dumps(d, separators=(",", ":")).encode()).decode().rstrip("=") + "]"
        note = str(note or "").strip()[:500]
        body = f"📍 Shared a waypoint: {d['n']} ({where}). Open Quantum to save it.\n" + (note + "\n" if note else "") + tag
        sent, errs, msgs = 0, [], {}
        for i in ids:
            r = self.social_send(i, body)
            if r.get("ok"):
                sent += 1
                msgs[i] = r.get("message")
            else:
                errs.append(r.get("error") or "Couldn't send it")
        if not sent:
            return {"ok": False, "error": errs[0] if errs else "Couldn't send it"}
        return {"ok": True, "sent": sent, "failed": len(errs), "error": errs[0] if errs else None, "messages": msgs}

    def save_shared_waypoint(self, tag, sender=""):
        """Save a waypoint a friend sent you (the [qwp1:...] tag from their message) to your own waypoints."""
        m = WP_TOKEN.search(str(tag or ""))
        try:
            raw = m.group(1)
            d = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode())
            pos = tuple(float(x) for x in d["p"])
            assert len(pos) == 3 and all(math.isfinite(x) for x in pos)
            kind, system, body = d.get("k"), str(d.get("s") or ""), d.get("b")
            assert kind in ("space", "surface")
        except Exception:
            return {"ok": False, "error": "This shared waypoint couldn't be read"}
        if system not in SYSTEMS:
            return {"ok": False, "error": f"Quantum doesn't know the {system or 'unknown'} system yet"}
        if kind == "surface" and body not in self._db.bodies:
            return {"ok": False, "error": f"Quantum doesn't know {body} yet. An update may bring it"}
        with self._lock:
            for L in self._db.locations.values():         # already saved: point at it rather than make a copy
                if L.source == "user" and L.system == system and L.body == body and dist(L.pos, pos) < 5:
                    return {"ok": True, "name": L.name, "already": True}
            name = self._db.unique_name(re.sub(r"\s+", " ", str(d.get("n") or "Shared waypoint")).strip()[:60] or "Shared waypoint")
            who = str(sender or "").strip()[:40]
            notes = " · ".join(x for x in (f"From {who}" if who else "", str(d.get("no") or "")[:200]) if x)
            loc = Location(name, kind, pos, body if kind == "surface" else None, str(d.get("pad") or "unknown"), notes,
                           "user", system, pinned=True, created=time.time())
            self._db.locations[name] = loc
            self._db.save()
            self._db_changed()
        return {"ok": True, "name": name, "body": loc.body, "system": system}

    # ---- an org event's meeting point: a waypoint that travels with the event (stored on the server with it), so
    # everyone invited can save it to their own waypoints and put it on their route
    def _pos_payload(self, name, pos, t, system):
        """A spot (global x/y/z at time t) as a shareable waypoint: on a planet or moon it's kept body-local, so it
        stays on the ground as the body turns, the same way your own waypoints are saved."""
        b = self._db.body_near(pos, system)
        if b:
            return {"n": name, "k": "surface", "p": [round(float(x), 1) for x in b.to_local(pos, t)], "s": system, "b": b.name}
        return {"n": name, "k": "space", "p": [round(float(x), 1) for x in pos], "s": system}

    def event_meeting_point(self, how, value=""):
        """A meeting point for an org event. how: 'here' (your last /showlocation), 'waypoint' (one of your saved
        waypoints, by name) or 'coords' (typed coordinates: /showlocation numbers, x y z, or a planet with latitude
        and longitude). {ok, waypoint, label}"""
        with self._lock:
            if how == "here":
                if not self._player:
                    return {"ok": False, "error": "No position yet. Type /showlocation in game chat first"}
                d = self._pos_payload("Meeting point", self._player, self._player_t or time.time(), self._player_sys)
            elif how == "waypoint":
                L = self._db.locations.get(str(value or ""))
                if not L or L.source != "user":
                    return {"ok": False, "error": "That isn't one of your waypoints"}
                d = self._wp_payload(L.name)
            elif how == "coords":
                c = self._parse_coords(value)
                if not c:
                    return {"ok": False, "error": "Those don't look like coordinates. Paste /showlocation numbers, x y z, or a planet with latitude and longitude"}
                d = self._pos_payload("Meeting point", c["pos"], time.time(), c["system"])
            else:
                return {"ok": False, "error": "Unknown meeting point"}
            if not d or d.get("s") not in SYSTEMS:
                return {"ok": False, "error": "Quantum couldn't tell which system that's in"}
            d.pop("no", None)
            where = f"on {d['b']}, {d['s']}" if d.get("b") else f"in space, {d['s']}"
            return {"ok": True, "waypoint": d, "label": where}

    def event_meeting_save(self, waypoint, title="", org=""):
        """Save an event's meeting point to your own waypoints (named after the event): {ok, name, already?}.
        Put it on your route with add_stops afterwards."""
        if not isinstance(waypoint, dict):
            return {"ok": False, "error": "This event's meeting point couldn't be read"}
        d = dict(waypoint)
        t = re.sub(r"\s+", " ", str(title or "")).strip()
        d["n"] = (f"{t} meeting point" if t else d.get("n") or "Meeting point")[:60]
        tag = "[qwp1:" + base64.urlsafe_b64encode(json.dumps(d, separators=(",", ":")).encode()).decode().rstrip("=") + "]"
        return self.save_shared_waypoint(tag, org)

    def social_username(self, name):
        """Choose your username (@name): unique, 3-20 letters, numbers, _ and ."""
        return self._social_result(self._social_call("username", {"username": str(name or "")[:40]}))

    def social_set_status(self, status):
        if status not in ("online", "away", "invisible"):
            return {"ok": False, "error": "Unknown status"}
        self._settings["social_status"] = status
        self._save_settings()
        r = self._social_call("status", {"status": status, "playing": bool(self._soc["playing"])})
        return self._social_result(r)
