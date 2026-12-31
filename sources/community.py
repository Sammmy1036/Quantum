"""Community prices: datarunner reports from Quantum users, from the Quantum API (server/).

Each report there was checked against UEX's own copy before it's served, and is dropped if UEX
declines it. Quantum shows whichever is newer for each terminal, commodity and side: UEX's price
or the community report. Once UEX publishes its own newer data, that wins again by itself.

The Quantum API at DEFAULT_URL is built in; "community_url" in settings.json overrides it (set it
to "off" to turn community prices off).
"""
import json
import threading
import time
import urllib.error
import urllib.request

import clientid

TTL = 120
DEFAULT_URL = "https://quantumsc.org"


class Community:
    def __init__(self, url_getter, test_getter, session_getter=None, on_signed_out=None):
        self._url, self._test = url_getter, test_getter
        self.place_results = {}       # name -> what the server said about the last position you sent
        self.align_results = {}       # body -> what the server said about the last alignment you sent
        self._session = session_getter or (lambda: None)
        self._on_signed_out = on_signed_out or (lambda: None)
        self._cache, self._at, self._lock = {}, 0, threading.Lock()
        self.last_error = None

    @property
    def url(self):
        u = self._url()
        u = DEFAULT_URL if u is None else u.strip()
        return "" if u.lower() == "off" else u.rstrip("/")

    def _req(self, path, body=None, timeout=10, session=True, headers=None):
        sess = (self._session() or "").strip() if session else ""
        req = urllib.request.Request(self.url + path, data=json.dumps(body).encode("utf-8") if body is not None else None,
                                     method="POST" if body is not None else "GET",
                                     headers={"Content-Type": "application/json", "Accept": "application/json",
                                              "User-Agent": "Quantum", **({"X-Quantum-Session": sess} if sess else {}),
                                              **({"X-Quantum-Client": clientid.header()} if clientid.header() else {}),
                                              **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                out = json.loads(r.read().decode("utf-8"))
            self.last_reply = time.time()            # the server answered: no separate health check needed for a while
        except urllib.error.HTTPError as e:
            try:
                out = json.loads(e.read().decode("utf-8"))
            except Exception:
                return {"status": f"http_{e.code}"}
            if e.code < 500:
                self.last_reply = time.time()
        if sess and isinstance(out, dict) and out.get("status") == "sign_in_needed":
            self._on_signed_out()                              # the server forgot this sign-in: get a new one
        if isinstance(out, dict) and out.get("status") == "unofficial_client":
            out.setdefault("message", out.get("detail") or "The Quantum server only accepts official releases of Quantum.")
            self.last_error = out["message"]
        return out

    def login(self, secret):
        if not self.url:
            return {"status": "off"}
        try:
            return self._req("/v1/login", {"secret": secret}, timeout=20, session=False)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    def logout(self, session):
        if not self.url or not session:
            return
        try:
            req = urllib.request.Request(self.url + "/v1/logout", data=b"{}", method="POST",
                                         headers={"Content-Type": "application/json", "User-Agent": "Quantum",
                                                  "X-Quantum-Session": session,
                                                  **({"X-Quantum-Client": clientid.header()} if clientid.header() else {})})
            urllib.request.urlopen(req, timeout=8).close()
        except Exception:
            pass

    def _acct(self, path, body=None, token=None, agent=None, timeout=10):
        if not self.url:
            return {"status": "off"}
        h = {}
        if token:
            h["X-Quantum-Account"] = token
        if agent:
            h["User-Agent"] = agent
        try:
            return self._req(path, body, timeout=timeout, session=False, headers=h)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    def device_start(self, agent):
        """{status: ok, device_code, user_code, verify_url, interval, expires_in} | not_found (accounts off) | ..."""
        r = self._acct("/v1/device/start", {}, agent=agent)
        return {"status": "unavailable"} if r.get("status") in ("http_404", "not_found") else r

    def device_poll(self, device_code):
        """{status: pending | slow_down | ok (with session, email, uex) | denied | expired | unreachable}"""
        return self._acct("/v1/device/poll", {"device_code": device_code})

    def account_me(self, token):
        """{status: ok, email, uex} | signed_out | unreachable"""
        r = self._acct("/v1/account/me", token=token, timeout=8)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def account_logout(self, token):
        return self._acct("/v1/account/logout", {}, token=token, timeout=8)

    def account_login(self, email, password, agent):
        """Sign in with the account's email and password. {status: ok (with session, email, uex) | invalid_credentials |
        unconfirmed | locked | disabled | requests_limit_reached | unavailable | unreachable, message}"""
        r = self._acct("/v1/account/login", {"email": email, "password": password, "agent": agent}, agent=agent, timeout=20)
        return {"status": "unavailable"} if r.get("status") in ("http_404", "not_found") else r

    def uex_keys_get(self, token):
        """The UEX keys saved in the account: {status: ok, stored, token, secret, updated} | unreadable | signed_out ..."""
        r = self._acct("/v1/account/uex-keys", token=token, timeout=10)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def uex_keys_save(self, token, bearer, secret):
        """Save these UEX keys in the account (the server checks them with UEX first). {status: ok, uex, keys} | invalid_token ..."""
        return self._acct("/v1/account/uex-keys", {"token": bearer, "secret": secret or None}, token=token, timeout=30)

    def uex_keys_remove(self, token):
        return self._acct("/v1/account/uex-keys/remove", {}, token=token, timeout=10)

    def link_uex(self, token, secret):
        """Link the UEX name this secret key belongs to (the server asks UEX, then forgets the key).
        {status: ok, uex} | invalid_secret_key | banned | signed_out | unreachable ..."""
        return self._acct("/v1/account/link-uex", {"secret": secret}, token=token, timeout=20)

    def fleet_sync(self, token, data):
        """A copy of My Fleet and the gear loadouts for the website: {status: ok, updated} | too_big | signed_out ..."""
        r = self._acct("/v1/fleet/sync", data, token=token, timeout=60)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def wishlist_sync(self, token, items):
        """Put this PC's wish list together with the account's (server: wishlist.py).
        {status: ok, items, updated} | too_big | signed_out | not_found (server without wish lists yet) ..."""
        r = self._acct("/v1/wishlist/sync", {"items": items}, token=token, timeout=20)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def personal(self, token, path="mine", body=None):
        """Personal inventory, blueprints you have and personal goals (server: personal.py): GET mine, POST sync,
        inventory/to-org, inventory/from-org."""
        r = self._acct(f"/v1/personal/{path}", body, token=token, timeout=25)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def wikelo(self):
        """Wikelo's orders, as the server last read them from the Star Citizen Wiki (server: wikelo.py)."""
        r = self._acct("/v1/wikelo", timeout=20)
        return {"status": "not_found"} if r.get("status") == "http_404" else r

    def jobs(self, token, path="mine", body=None):
        """Daily and weekly role jobs (server: jobs.py): GET mine, or POST prefer / reroll / progress / badges."""
        r = self._acct(f"/v1/jobs/{path}", body, token=token, timeout=20)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def stats(self, token, path="mine", body=None):
        """Session stats and the earnings log kept with the account (server: statsync.py): GET mine, POST sync / clear."""
        r = self._acct(f"/v1/stats/{path}", body, token=token, timeout=30)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def gear_sync(self, token, items):
        """Put this PC's gear loadouts together with the account's (server: gearsync.py).
        {status: ok, items, updated} | too_big | signed_out | not_found (server without it yet) ..."""
        r = self._acct("/v1/gear/sync", {"items": items}, token=token, timeout=20)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def calendar_sync(self, token, items):
        """Put this PC's calendar together with the account's (server: mycalendar.py).
        {status: ok, items, updated} | too_big | signed_out | not_found (server without calendars yet) ..."""
        r = self._acct("/v1/calendar/sync", {"items": items}, token=token, timeout=20)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def piracy(self):
        """Piracy sightings (server: piracy.py): {places: {name: {reporters, reports, last, flagged}}, confirm,
        window_days, cooldown_h}, or None if the server can't be reached or doesn't have them yet."""
        if not self.url:
            return None
        try:
            r = self._req("/v1/piracy", timeout=8, session=False)
        except Exception as e:
            self.last_error = str(e)
            return None
        return r if isinstance(r, dict) and r.get("status") == "ok" else None

    def piracy_place(self, place, rng="14"):
        """One place's piracy record (server: piracy.py): totals, sightings per day, latest reports, named pirates.
        None if the server can't be reached; {status: "not_found"} on a server without records yet."""
        if not self.url:
            return None
        import urllib.parse
        try:
            r = self._req("/v1/piracy/place?" + urllib.parse.urlencode({"name": place, "range": rng}), timeout=10, session=False)
        except Exception as e:
            self.last_error = str(e)
            return None
        return r if isinstance(r, dict) else None

    def piracy_pirates(self, name=None, q=None):
        """The known-pirate database (server: piracy.py): every pirate, one pirate's profile with name, or the
        pirates whose name contains q. None if the server can't be reached."""
        if not self.url:
            return None
        import urllib.parse
        try:
            path = ("/v1/piracy/pirate?" + urllib.parse.urlencode({"name": name}) if name else
                    "/v1/piracy/pirates?" + urllib.parse.urlencode({"q": q}) if q else "/v1/piracy/pirates")
            r = self._req(path, timeout=10, session=False)
        except Exception as e:
            self.last_error = str(e)
            return None
        return r if isinstance(r, dict) else None

    def piracy_rsi(self, name):
        """A known pirate's public RSI profile (server: piracy.py): photo, name and handle, main org.
        None if the server can't be reached."""
        if not self.url:
            return None
        import urllib.parse
        try:
            r = self._req("/v1/piracy/rsi?" + urllib.parse.urlencode({"name": name}), timeout=20, session=False)
        except Exception as e:
            self.last_error = str(e)
            return None
        return r if isinstance(r, dict) else None

    def piracy_mine(self, token, place):
        """Ids of your own reports at a place: {status: ok, ids} | signed_out | not_found (older server) ..."""
        import urllib.parse
        r = self._acct("/v1/piracy/mine?" + urllib.parse.urlencode({"name": place}), token=token, timeout=10)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def piracy_withdraw(self, token, rid):
        """Withdraw one of your own reports: {status: ok} | not_found | signed_out ..."""
        r = self._acct("/v1/piracy/withdraw", {"id": rid}, token=token, timeout=10)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def piracy_report(self, token, place, system, details=None):
        """Report pirates at a place: {status: ok, counted, reporters, flagged, confirm, again_at} | signed_out ..."""
        r = self._acct("/v1/piracy/report", {**(details or {}), "place": place, "system": system}, token=token, timeout=15)
        return {"status": "signed_out"} if r.get("status") == "http_401" else r

    def industry(self, token, path, body=None, timeout=12):
        """Industry (server: industry.py): GET wrecks / signatures, POST wreck/report, wreck/withdraw, rock/report.
        Reading works signed out; reporting needs the account. {status: ok, ...} | unavailable (a server without
        it yet) | signed_out | unreachable ..."""
        if not self.url:
            return {"status": "unavailable"}
        try:
            r = self._acct("/v1/industry/" + path, body, token=token, timeout=timeout)
        except Exception as e:
            self.last_error = str(e)
            return {"status": "unreachable"}
        st = r.get("status") if isinstance(r, dict) else None
        if st == "http_401":
            return {"status": "signed_out"}
        if st in ("http_404", "not_found") and path.split("?")[0] in ("wrecks", "signatures", "rock/report", "wreck/report"):
            return {"status": "unavailable"}
        return r if isinstance(r, dict) else {"status": "unreachable"}

    def wishlist_clear(self, token):
        return self._acct("/v1/wishlist/clear", {}, token=token, timeout=10)

    def fleet_clear(self, token):
        """Remove the website's copy of My Fleet."""
        return self._acct("/v1/fleet/clear", {}, token=token, timeout=10)

    def account_avatar(self, token, image):
        """Your profile photo (a small JPEG/PNG data: URL, or None to remove it) kept with your Quantum account,
        so it follows you to the website and other PCs. {status: ok} | not_found (server without photos yet) ..."""
        return self._acct("/v1/account/avatar", {"image": image}, token=token, timeout=30)

    # ---- Marketplace (server: market.py). Browsing works signed out too; everything else needs the account.
    def market(self, token, path, body=None, timeout=15):
        r = self._acct("/v1/market/" + path, body, token=token, timeout=timeout)
        st = r.get("status")
        if st == "http_401":
            return {"status": "signed_out"}
        if st == "http_404" or (st == "not_found" and path.split("?")[0] in ("browse", "mine", "escrow", "create", "contact")):
            return {"status": "unavailable"}
        return r

    # ---- Orgs (server: orgs.py)
    def orgs(self, token, path, body=None, timeout=15):
        if not token:
            return {"status": "signed_out"}
        r = self._acct("/v1/orgs/" + path, body, token=token, timeout=timeout)
        st = r.get("status")
        if st == "http_401":
            return {"status": "signed_out"}
        if st == "http_404" or (st == "not_found" and path.split("?")[0] in ("mine", "browse", "create")):
            return {"status": "unavailable"}
        return r

    # ---- Services on duty: medics, towing, refuelling, escorts, rentals (server: dispatch.py)
    def dispatch(self, token, path, body=None, timeout=12):
        if not token:
            return {"status": "signed_out"}
        r = self._acct("/v1/dispatch/" + path, body, token=token, timeout=timeout)
        st = r.get("status")
        if st == "http_401":
            return {"status": "signed_out"}
        if st == "http_404" or (st == "not_found" and path.split("?")[0] in ("mine", "providers", "desk", "duty")):
            return {"status": "unavailable"}
        return r

    def squad(self, token, path="", body=None, timeout=10):
        """GET /v1/squad (path "") or POST /v1/squad/<path> (server: orgsquad.py). {status: ok, ...} | signed_out |
        unavailable (a server without squads) | requests_limit_reached | unreachable ..."""
        if not token:
            return {"status": "signed_out"}
        r = self._acct("/v1/squad" + (f"/{path}" if path else ""), body, token=token, timeout=timeout)
        st = r.get("status")
        if st == "http_401":
            return {"status": "signed_out"}
        if st == "http_404" or (st == "not_found" and not path):
            return {"status": "unavailable"}
        return r

    # ---- Friends and messages (server: social.py). Every call is signed in to the Quantum account.
    def social(self, token, path, body=None, timeout=10):
        """GET (body None) or POST /v1/social/<path>. {status: ok, ...} | signed_out | unavailable (server without
        the social features, or accounts off) | requests_limit_reached | unreachable ..."""
        if not token:
            return {"status": "signed_out"}
        r = self._acct("/v1/social/" + path, body, token=token, timeout=timeout)
        st = r.get("status")
        if st == "http_401":
            return {"status": "signed_out"}
        if st in ("http_404", "not_found") and path.split("?")[0] in ("state", "search", "messages", "blocked"):
            return {"status": "unavailable"}
        return r

    def health(self):
        if not self.url:
            return {"ok": False, "error": "No server set"}
        try:
            r = self._req("/v1/health", timeout=6)
            return {"ok": r.get("status") == "ok", "verifying": r.get("verifying"), "error": None if r.get("status") == "ok" else r.get("status")}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def prices(self, fresh=False):
        """{(id_terminal, id_commodity, side): report} -- the newest verified report of each."""
        if not self.url:
            return {}
        with self._lock:
            if not fresh and time.time() - self._at < TTL:
                return self._cache
        try:
            r = self._req("/v1/prices" + ("?test=1" if self._test() else ""))
            data = (r.get("data") or []) if r.get("status") == "ok" else []
            cache = {(p["id_terminal"], p["id_commodity"], p["side"]): p for p in data}
            self.last_error = None if r.get("status") == "ok" else r.get("status")
        except Exception as e:                                 # server down: UEX data alone, as before
            self.last_error = str(e)
            with self._lock:
                self._at = time.time() - TTL + 30              # try again in 30 s, not on every call
                return self._cache
        with self._lock:
            self._cache, self._at = cache, time.time()
            return cache

    def pics_find(self, kind, refs, size, any_page=False):
        """Which picture each wiki page ("page") or file ("file") has, from the server's shared lookups (its picstore.py):
        {ref: address or None}; what it doesn't know is left out. {} when it can't be asked or is too old for this."""
        if not self.url or time.time() < getattr(self, "_find_off", 0):
            return {}
        out = {}
        for i in range(0, len(refs), 100):
            try:
                r = self._req("/v1/pics/find", {"kind": kind, "refs": refs[i:i + 100], "size": size, "any": any_page}, timeout=25, session=False)
            except Exception:
                r = {}
            if r.get("status") != "ok":                      # an older server: not again for hours; else in a few minutes
                self._find_off = time.time() + (6 * 3600 if r.get("status") in ("not_found", "http_404", "unofficial_client") else 300)
                break
            out.update(r.get("pics") or {})
        return out

    def profile(self, username):
        """The datarunner's profile kept on the server: reports, rating, rank, history."""
        if not self.url or not username:
            return None
        import urllib.parse
        try:
            r = self._req("/v1/profile?" + urllib.parse.urlencode({"username": username, **({"test": 1} if self._test() else {})}),
                          timeout=6)
            return r if r.get("status") == "ok" else None
        except Exception as e:
            self.last_error = str(e)
            return None

    def backup_put(self, slot, auth, blob):
        """Store your encrypted backup. {status: ok | wrong_key | requests_limit_reached | unreachable ...}"""
        if not self.url:
            return {"status": "off"}
        try:
            return self._req("/v1/backup", {"slot": slot, "auth": auth, "blob": blob}, timeout=20)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    def backup_get(self, slot, auth, delete=False):
        """Your encrypted backup: {status: ok, blob, updated} | no_backup | wrong_key | deleted | unreachable."""
        if not self.url:
            return {"status": "off"}
        try:
            return self._req("/v1/backup/get", {"slot": slot, "auth": auth, **({"delete": True} if delete else {})}, timeout=20)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    @staticmethod
    def _http_status(e):
        try:
            return json.loads(e.read().decode("utf-8"))
        except Exception:
            return {"status": f"http_{e.code}"}

    def update_user(self, username, display=None, avatar=None):
        """Tell the server your UEX avatar and name (as read from UEX), for the Top 10."""
        if not self.url or not username:
            return False
        try:
            r = self._req("/v1/user", {"username": username, "display": display, "avatar": avatar}, timeout=8)
            return r.get("status") == "ok"
        except Exception as e:
            self.last_error = str(e)
            return False

    def leaderboard(self, me=None):
        if not self.url:
            return None
        import urllib.parse
        try:
            r = self._req("/v1/leaderboard" + ("?" + urllib.parse.urlencode({"me": me}) if me else ""), timeout=8)
            return r if r.get("status") == "ok" else None
        except Exception as e:
            self.last_error = str(e)
            return None

    PHOTOS_FOR = 300

    def photos(self, fresh=False):
        if not self.url:
            return {}
        if not fresh and getattr(self, "_photos_at", 0) > time.time() - self.PHOTOS_FOR:
            return self._photos
        try:
            r = self._req("/v1/photos", timeout=8)
            got = (r.get("photos") or {}) if r.get("status") == "ok" else {}
            self._photos = {k: self.url + v["url"] for k, v in got.items()}
            self._overrides = {k: self.url + v["url"] for k, v in got.items() if v.get("override")}
        except Exception:
            self._photos = getattr(self, "_photos", {})
            self._overrides = getattr(self, "_overrides", {})
            self._photos_at = time.time() - self.PHOTOS_FOR + 30      # server down: try again in 30 s
            return self._photos
        self._photos_at = time.time()
        return self._photos

    def photo_overrides(self):
        """{lowercase name: picture URL}: the pictures the server owner chose over the wiki's or UEX's."""
        self.photos()
        return getattr(self, "_overrides", {}) if self.url else {}

    def submit_photo(self, kind, name, data_url, username, replace=False):
        """replace: the server owner putting this picture in place of the one shown now (live at once)."""
        if not self.url:
            return {"ok": False, "error": "Community features are off"}
        try:
            body = {"kind": kind, "name": name, "image": data_url, "username": username}
            if replace:
                body["replace"] = True
            r = self._req("/v1/photos", body, timeout=60)
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if r.get("status") != "ok":
            return {"ok": False, "error": r.get("detail") or r.get("status")}
        if r.get("approved"):
            self._photos_at = 0                                 # live now: fetch the list again next time
        return {"ok": True, "approved": bool(r.get("approved")), "url": self.url + r["url"] if r.get("url") else None}

    def trust(self, username):
        """{trusted, signed_in, info} from the server, or None if it can't be reached."""
        if not self.url or not username:
            return None
        import urllib.parse
        try:
            r = self._req("/v1/trust?" + urllib.parse.urlencode({"username": username}), timeout=12)
            return r if r.get("status") == "ok" else None
        except Exception:
            return None

    def routes(self):
        """Trade routes other Quantum users shared (the last week's)."""
        if not self.url:
            return []
        try:
            r = self._req("/v1/routes", timeout=8)
            return r.get("routes") or [] if r.get("status") == "ok" else []
        except Exception:
            return []

    def share_route(self, route, username):
        if not self.url:
            return {"ok": False, "error": "Community features are off"}
        try:
            r = self._req("/v1/routes", dict(route, username=username), timeout=15)
        except Exception as e:
            return {"ok": False, "error": str(e)}
        return {"ok": True} if r.get("status") == "ok" else {"ok": False, "error": r.get("detail") or r.get("status")}

    def places(self):
        """{places: positions other Quantum users found, missing: places UEX lists that datarunners
        agree don't exist}, or None."""
        if not self.url:
            return None
        try:
            r = self._req("/v1/places", timeout=8)
            # pending: {name: readings so far} for corrections still waiting on a second datarunner (a
            # server that doesn't send it yet just means none are listed as jobs)
            return {"places": r.get("places") or {}, "missing": r.get("missing") or [], "pads": r.get("pads") or {},
                    "pending": r.get("pending") or {}} \
                if r.get("status") == "ok" else None
        except Exception as e:
            self.last_error = str(e)
            return None

    def post_missing(self, name, username=None, on_done=None):
        """Report that a place doesn't exist in the game. In the background; on_done(True) once answered."""
        if not self.url:
            return

        def send():
            try:
                r = self._req("/v1/places/missing", {"name": name, "username": username}, timeout=15)
                on_done and on_done(True)
            except Exception as e:
                self.last_error = str(e)
                on_done and on_done(False)
        threading.Thread(target=send, daemon=True).start()

    def post_bug(self, report):
        """Send a bug report from Settings. {status: ok, id} | requests_limit_reached | unreachable ..."""
        if not self.url:
            return {"status": "off"}
        try:
            return self._req("/v1/bugs", report, timeout=60 if report.get("log") else 15)   # (a Game.log takes longer)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    def post_alignment(self, entry, on_done=None):
        """Share a planet or moon alignment you made, for this game build, in the background. It counts
        toward your rank once another datarunner's alignment of that body agrees. on_done(True) once the
        server has taken it (or refused it for good), on_done(False) when it couldn't be reached or asked
        for a new sign-in, so the caller keeps it and sends it again later."""
        if not self.url or not entry.get("username") or not entry.get("build"):
            on_done and on_done(False)
            return
        self.align_results[entry.get("body")] = {"state": "sending", "at": time.time()}

        def send():
            try:
                r = self._req("/v1/alignments", entry, timeout=15)
            except Exception as e:
                self.last_error = str(e)
                self.align_results[entry.get("body")] = {"state": "queued", "error": str(e), "at": time.time()}
                on_done and on_done(False)
                return
            st = (r or {}).get("status")
            # a server error, a lost sign-in or "slow down" is tried again later; anything else is an answer
            retry = st in (None, "sign_in_needed", "slow_down", "try_later", "requests_limit_reached") or str(st).startswith("http_5")
            self.align_results[entry.get("body")] = {"state": "done" if st == "ok" else "queued" if retry else "error",
                                                     "error": None if st == "ok" else st, "at": time.time()}
            on_done and on_done(not retry)
        threading.Thread(target=send, daemon=True).start()

    def alignments(self, build):
        """{agreed: {body: entry}, waiting: {body: people}} for one game build, or None if unreachable."""
        if not self.url or not build:
            return None
        import urllib.parse
        try:
            r = self._req("/v1/alignments?" + urllib.parse.urlencode({"build": build}), timeout=8)
            if r.get("status") != "ok":
                return None
            return {"agreed": {a["body"]: a for a in r.get("alignments") or []}, "waiting": r.get("waiting") or {}}
        except Exception as e:
            self.last_error = str(e)
            return None

    def post_breath(self, entry, on_done=None):
        """Share whether the air was breathable where you stood on a planet or moon (the game's own telemetry
        flag), in the background. on_done(True) once the server has an answer for it, on_done(False) when it
        couldn't be reached, so the caller keeps it and sends it again later."""
        if not self.url or not entry.get("username") or not entry.get("build"):
            on_done and on_done(False)
            return

        def send():
            try:
                r = self._req("/v1/breathability", entry, timeout=15)
            except Exception as e:
                self.last_error = str(e)
                on_done and on_done(False)
                return
            st = (r or {}).get("status")
            retry = st in (None, "sign_in_needed", "slow_down", "try_later", "requests_limit_reached") or str(st).startswith("http_5")
            on_done and on_done(not retry)
        threading.Thread(target=send, daemon=True).start()

    def breathability(self):
        """{agreed: {body: {breathable, build, reporters, at}}, waiting: {body: people}}, or None if unreachable."""
        if not self.url:
            return None
        try:
            r = self._req("/v1/breathability", timeout=8)
            if r.get("status") != "ok":
                return None
            return {"agreed": r.get("bodies") or {}, "waiting": r.get("waiting") or {}, "set": r.get("set")}
        except Exception as e:
            self.last_error = str(e)
            return None

    def post_armistice(self, entry, on_done=None):
        """Share that the game said you'd entered an armistice zone at a place (Game.log), in the background.
        on_done(True) once the server has it, on_done(False) to keep it and send it again later."""
        if not self.url or not entry.get("username") or not entry.get("place"):
            on_done and on_done(False)
            return

        def send():
            try:
                r = self._req("/v1/armistice", entry, timeout=15)
            except Exception as e:
                self.last_error = str(e)
                on_done and on_done(False)
                return
            st = (r or {}).get("status")
            retry = st in (None, "sign_in_needed", "slow_down", "try_later", "requests_limit_reached") or str(st).startswith("http_5")
            on_done and on_done(not retry)
        threading.Thread(target=send, daemon=True).start()

    def armistice(self):
        """{set: {place: {status, note}}, places: {place: {...}}, waiting}, or None if unreachable (or a server
        without armistice zones yet)."""
        if not self.url:
            return None
        try:
            r = self._req("/v1/armistice", timeout=8)
            if r.get("status") != "ok":
                return None
            return {"set": r.get("set") or {}, "places": r.get("places") or {}, "waiting": r.get("waiting") or {},
                    "wiki": r.get("wiki") or {}}
        except Exception as e:
            self.last_error = str(e)
            return None

    def post_pad(self, name, pad, username=None):
        """Report a place's landing pad size, in the background."""
        if not self.url:
            return

        def send():
            try:
                self._req("/v1/places/pad", {"name": name, "pad": pad, "username": username}, timeout=15)
            except Exception as e:
                self.last_error = str(e)
        threading.Thread(target=send, daemon=True).start()

    def claims(self):
        """Jobs other datarunners have accepted: {job: {by, until}}, or None if the server's away."""
        if not self.url:
            return None
        try:
            r = self._req("/v1/jobs/claims", timeout=8)
            return r.get("claims") or {} if r.get("status") == "ok" else None
        except Exception as e:
            self.last_error = str(e)
            return None

    def claim(self, job, username, release=False):
        """Accept a job ("t:<terminal id>" or "p:<place>"), or let it go. {status: ok, until} | taken (by, until)."""
        if not self.url:
            return {"status": "off"}
        try:
            return self._req("/v1/jobs/claim", {"job": job, "username": username, **({"release": True} if release else {})},
                             timeout=10)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    def withdraw_place(self, name, username=None):
        """Take back a station position you sent. {status: ok, withdrawn} | not_yours | unreachable."""
        if not self.url:
            return {"status": "off"}
        try:
            return self._req("/v1/places/withdraw", {"name": name, "username": username}, timeout=15)
        except Exception as e:
            return {"status": "unreachable", "detail": str(e)}

    RETRY_WAITS = (10, 30)              # s between the 3 tries; after that it's re-sent later

    def post_place(self, name, entry, username=None, on_done=None):
        """Share a position this user set with /showlocation, in the background. A server that can't
        be reached is tried 3 times over about a minute; on_done(True) once the server has answered
        (accepted, or refused for good), on_done(False) if it never could be reached."""
        if not self.url:
            return
        # "fix": a corrected position for a place that's already on the map (not a new one): the server
        # handles it like any other reading (live once a second datarunner agrees, or a trusted one sends it)
        msg = {"name": name, "system": entry.get("system"), "username": username, **({"fix": True} if entry.get("fix") else {}),
               **({"body": entry["body"], "local": entry["local"],
                   # the alignment the local spot was worked out with, and the reading itself, so other
                   # users' maps can put it in their own planet's frame
                   **({"offset": entry["offset"]} if entry.get("offset") is not None else {}),
                   **({"reading": entry["reading"]} if entry.get("reading") else {})}
                  if entry.get("local") else {"pos": entry.get("pos")})}

        self.place_results[name] = {"state": "sending", "at": time.time()}

        def send():
            for attempt in range(len(self.RETRY_WAITS) + 1):
                try:
                    r = self._req("/v1/places", msg, timeout=15)
                except Exception as e:
                    self.last_error = str(e)
                    if attempt < len(self.RETRY_WAITS):
                        self.place_results[name] = {"state": "sending", "retry": attempt + 1, "error": str(e), "at": time.time()}
                        time.sleep(self.RETRY_WAITS[attempt])
                        continue
                    self.place_results[name] = {"state": "queued", "error": str(e), "at": time.time()}
                    on_done and on_done(False)
                    return
                ok = r.get("status") == "ok"
                self.place_results[name] = {"state": "done" if ok else "error", "shared": bool(r.get("shared")),
                                            "reporters": r.get("reporters"), "error": None if ok else r.get("status"),
                                            "at": time.time()}
                on_done and on_done(True)
                return
        threading.Thread(target=send, daemon=True).start()

    def post(self, body, sides, ids, username, date_added, test, display=None, avatar=None):
        """After a report UEX accepted (or a test report): send it on. -> {ok, states | error}, or None
        when community prices are off."""
        if not self.url:
            return None
        reports = []
        for i, p in enumerate(body.get("prices") or []):
            side = sides[i] if i < len(sides) else "buy"
            try:
                uex_id = int(ids[i]) if i < len(ids) else 0
            except (TypeError, ValueError):
                uex_id = 0
            if not test and not uex_id:
                continue
            reports.append({"uex_id": uex_id, "id_commodity": p.get("id_commodity"), "side": side,
                            "price": p.get(f"price_{side}"), "scu": p.get(f"scu_{side}"), "status": p.get(f"status_{side}"),
                            "is_missing": 1 if p.get("is_missing") else 0})
        if not reports:
            return {"ok": False, "error": "no UEX report IDs to send"}
        msg = {"id_terminal": body.get("id_terminal"), "username": username, "date_added": int(date_added or time.time()),
               "test": bool(test), "reports": reports, "display": display, "avatar": avatar}
        try:
            r = self._req("/v1/reports", msg, timeout=15)
        except Exception as e:
            self.last_error = str(e)
            return {"ok": False, "error": str(e)}
        with self._lock:
            self._at = 0                                       # pick it up on the next read
        if r.get("status") == "account_required":
            self.last_error = r.get("status")
            return {"ok": False, "error": "account_required",
                    "detail": "Sign in to your Quantum account (Profile) with your UEX name linked, so your reports count on Quantum."}
        if r.get("status") != "ok":
            self.last_error = r.get("status")
            return {"ok": False, "error": r.get("status"), "detail": r.get("detail")}
        if r.get("batch") and body.get("screenshot") and not test:
            threading.Thread(target=self._post_shot, args=(r["batch"], body["screenshot"]), daemon=True).start()
        return {"ok": True, "states": r.get("states") or {}}

    SHOT_W, SHOT_MAX = 1600, 880 * 1024

    def _post_shot(self, batch, b64):
        """A small copy of the report's screenshot, so the Quantum review team can see what was reported
        (kept 14 days on the server, then deleted). Best effort: a report never waits on it or fails over it."""
        import base64
        import io
        try:
            raw = base64.b64decode(b64)
            try:
                from PIL import Image
                im = Image.open(io.BytesIO(raw)).convert("RGB")
                if im.width > self.SHOT_W:
                    im = im.resize((self.SHOT_W, round(im.height * self.SHOT_W / im.width)))
                data = b""
                for q in (70, 55, 40):
                    out = io.BytesIO()
                    im.save(out, "JPEG", quality=q, optimize=True)
                    data = out.getvalue()
                    if len(data) <= self.SHOT_MAX:
                        break
            except Exception:
                data = raw if raw.startswith(b"\xff\xd8\xff") else b""
            if not data or len(data) > self.SHOT_MAX:
                return
            self._req("/v1/reports/shot", {"batch": batch, "image": "data:image/jpeg;base64," + base64.b64encode(data).decode("ascii")},
                      timeout=60)
        except Exception:
            pass

    def overlay(self, rows):
        """UEX's commodities_prices_all rows with any newer community report laid over them. Changed
        sides get community_<side> = {at, uex_status, test} so the page can label them."""
        reps = self.prices()
        if not reps:
            return rows
        by_key, out = {}, []
        for (tid, cid, side), p in reps.items():
            by_key.setdefault((tid, cid), {})[side] = p
        seen = set()
        for r in rows:
            key = (r.get("id_terminal"), r.get("id_commodity"))
            mine = by_key.get(key)
            if not mine:
                out.append(r)
                continue
            seen.add(key)
            r = dict(r)
            for side, p in mine.items():
                if p["date_added"] <= (r.get("date_modified") or 0):
                    continue                                   # UEX already has something newer
                _apply(r, side, p)
            out.append(r)
        for key, mine in by_key.items():                       # traded here per the community, not yet on UEX
            if key in seen:
                continue
            r = {"id_terminal": key[0], "id_commodity": key[1], "date_modified": 0}
            for side, p in mine.items():
                _apply(r, side, p)
            out.append(r)
        return out


def _apply(r, side, p):
    # UEX keeps one date for both sides of a row. Keep it before a report on one side moves it, so the
    # other side still shows its real age (trade routes skip prices over a day old: app.ROUTE_MAX_AGE_H).
    r.setdefault("uex_modified", r.get("date_modified") or 0)
    if p.get("is_missing"):
        r[f"price_{side}"] = 0
    else:
        r[f"price_{side}"] = p["price"]
        r["scu_buy" if side == "buy" else "scu_sell_stock"] = p.get("scu")
        r[f"status_{side}"] = p.get("status")
    r[f"community_{side}"] = {"at": p["date_added"], "uex_status": p.get("uex_status"), "test": p.get("test")}
    r["date_modified"] = max(r.get("date_modified") or 0, p["date_added"])
