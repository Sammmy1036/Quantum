"""Api, part of: The map: static and live data, route tasks and the route, waypoints, places named by the wiki, and shared calibrations.

A mixin of app.py's Api (class Api(... MapMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py."""
from qbase import *  # noqa: F401,F403


class MapMixin:
    # ------------------------------------------------------------ static data
    def _refresh_learned_locals(self):
        """Places on a planet you (or other datarunners) placed with /showlocation: keep them where the
        reading was when the planet's alignment changes (an alignment, a reset, the community's)."""
        key = tuple(sorted((b.name, round(b.rotation_offset_deg, 6)) for b in self._db.bodies.values()))
        if key == getattr(self, "_learned_key", None):
            return
        self._learned_key = key
        for name, l in self._learned_places().items():
            loc = self._db.locations.get(name)
            if loc is not None and loc.kind == "surface" and l.get("body") == loc.body and l.get("local"):
                loc.pos = learned_local(self._db, l)

    def get_static(self):
        with self._lock:
            self._refresh_learned_locals()
            bodies = sorted(self._db.bodies.values(), key=lambda b: -b.radius_m)
            unreleased = self._unreleased_bodies()
            out_b = []
            for b in bodies:
                # a moon's parent at least twice its size and close by (within 200 parent radii)
                parents = [p for p in bodies if p.system == b.system and p.radius_m >= 2 * b.radius_m
                           and (p.kind == "star" or dist(p.center, b.center) < 200 * p.radius_m)]
                parent = min(parents, key=lambda p: dist(p.center, b.center), default=None)
                out_b.append({"name": b.name, "center": b.center, "radius": b.radius_m, "system": b.system,
                              "kind": b.kind, "period": b.rotation_period_h, "offset": b.rotation_offset_deg,
                              "epoch": b.epoch_utc, "om": b.om_radius_m, "calibrated": b.calibrated,
                              "alignable": can_align(b) and b.name not in unreleased,
                              "align_note": align_note(b) or (f"Not in the LIVE game yet: comes with {unreleased[b.name]}"
                                                                    if b.name in unreleased else None),
                              "parent": parent.name if parent and b.kind != "star" else None,
                              "atmo": self._atmo_store().view(b)})       # can you breathe there (card line)
            hidden_keys = self._hidden_keys()
            unverified = gateways.unverified(self._learned_places())     # "Check its position" jobs
            fix_orig = getattr(self, "_fix_orig", {})
            fix_mine = {n for n, e in gateways.load_learned(PLACES_PATH).items() if e.get("fix")}
            locs = [{"name": l.name, "kind": l.kind, "pos": l.pos, "body": l.body, "pad": l.pad,
                     "notes": l.notes, "source": l.source, "system": l.system, "qt": l.qt,
                     "pinned": l.pinned, "created": l.created, "type": classify(l.name, l.category), "icon": l.icon,
                     # "to" only on the jump points themselves, so the UI doesn't treat the gateway
                     # station as a wormhole; the station gets "gate_to" and its jump point's name.
                     "to": gateways.leads_to(l.name) if l.name in gateways.JUMP_POINTS
                     or (l.name not in gateways.GATEWAYS and classify(l.name, l.category) == "jump") else None,
                     "gate_to": gateways.leads_to(l.name) if l.name in gateways.GATEWAYS else None,
                     "jump_point": gateways.jump_point_of(l.name), "station": gateways.station_of(l.name),
                     "unplaced": l.pos is None,
                     "placeable": gateways.system_of(l.name) is not None or l.name in getattr(self, "_uex_pending", {}),
                     "verify": l.pos is not None and l.name in unverified,
                     # a wrong spot can be reported for any place on the map (fixed: whose correction it shows)
                     "fixable": l.name in fix_orig or (l.pos is not None and self._fixable(l.name)),
                     "fixed": ("mine" if l.name in fix_mine else "community") if l.name in fix_orig else None,
                     "fix_pending": (getattr(self, "_fix_pending", {}) or {}).get(l.name) if l.name not in fix_mine else None,
                     "near": gateways.near_body(l.name),
                     "pad_shared": self._shared_pad(l.name),
                     **({"amen": self._services[l.name]["amenities"],
                         "pad_auto": services.pad_from(self._services[l.name]["amenities"])}
                        if l.name in self._services else {})}
                    for l in [*self._db.locations.values(), *self._unplaced.values()]
                    if l.pos is not None or _place_key(l.name) not in hidden_keys]
            info = {b["name"]: wiki.for_game_body(self._wiki, b["name"], b["kind"], b["system"]) for b in out_b}
            # Onyx Facilities' own frames (build_game_planet.py --onyx), for their floor plans (ui/js/onyx.js)
            onyx = {q["name"]: {"body": q.get("body"), "pos": q["local"], "rot": q["rot"]}
                    for q in ((getattr(self, "_game_bodies", None) or {}).get("places") or [])
                    if str(q.get("name", "")).startswith("Onyx Facility") and q.get("rot") and q.get("local")}
            return {"version": self._static_version, "bodies": out_b, "locations": locs, "systems": SYSTEMS, "onyx": onyx,
                    "wiki": {"bodies": info, "systems": (self._wiki or {}).get("systems", {})}}

    # ------------------------------------------------------------ live data
    def _log_spot(self, cur):
        """Best place the log puts you at -> (place, when, how), or (None, 0, None).
        Landed/docked there > arrived there by quantum > talking to its traffic control or entering it >
        just took off from it. Unknown places, deaths and quantum jumps under way give nothing."""
        cur, locs = cur or {}, self._db.locations
        spot = self._log_spot_any(cur, locs)
        # A guess in another system than the one the log says you're in is a wrong guess (a marker matched to
        # a same-word place elsewhere): systems only change through a gateway, and the log names those
        wsys = (self._tracker.where or {}).get("system")
        if spot[0] and wsys in nav_core.SYSTEMS and locs[spot[0]].system and locs[spot[0]].system != wsys:
            return None, 0, None
        return spot

    def _log_spot_any(self, cur, locs):
        if cur.get("dead"):
            return None, 0, None
        maybe = cur.get("maybe")
        if maybe in locs and not cur.get("place") and self._reading_near(maybe, cur.get("at") or 0):
            cur = {**cur, "place": maybe}             # logged in there, and your own reading agrees
        if cur.get("landing") and cur.get("place") in locs:
            place = cur["place"]
            # A city's landing zone is one id for the whole city, hangars included. Flying in, you set down in a
            # hangar at its spaceport (Teasa, some 8 km from Lorville's centre), so that's where the map puts you;
            # spawning in a hab you're in the city itself.
            if not cur.get("spawned"):
                port = next((sp for sp, v in SPACEPORTS.items() if v[0] == place and sp in locs), None)
                if port:
                    place = port
            return place, cur["at"], "landed"
        if cur.get("jump"):
            return (cur["near"], cur["at"], "jump") if cur.get("near") in locs else (None, 0, None)
        q = self._tracker.qt or {}
        if q.get("selected") and not q.get("arrived") and time.time() - q["selected"] < 1800:
            return None, 0, None                      # mid-jump you're not at the old place any more
        w = self._tracker.where or {}
        wp = self._tracker.place_for_code(w["code"]) if w.get("code") else None
        # Named before your latest quantum jump started: you've left it since. (After a jump out of Stanton Gateway
        # (Pyro) to Fuego the log names nothing new, and the gateway station stayed "where you are" all the way to
        # the Derelict Outpost.)
        jumped = (q.get("selected") or 0) if q.get("arrived") else 0     # (mid-jump is handled above)
        options = []
        if wp in locs and w.get("at") and w["at"] >= jumped:
            wc = spaceport_city(wp) or wp
            # a city the log names for a wide area (its moons, low over the planet) needs backing up
            if not (wc.split(" (")[0].lower() in nav_core.CITIES and wc in locs) or self._city_confirmed(wc, w["at"]):
                options.append((wp, w["at"], "log"))
        if cur.get("left") in locs and cur.get("at") and cur["at"] >= jumped:
            options.append((cur["left"], cur["at"], "left"))
        return max(options, key=lambda o: o[1]) if options else (None, 0, None)

    MAYBE_NEAR_M = 2_000

    def _reading_near(self, place, since):
        """Your latest /showlocation, taken since `since`, is within 2 km of a place."""
        L = self._db.locations.get(place)
        if L is None or L.pos is None or not self._player or not self._player_t or self._player_t < since \
                or self._player_sys != L.system:
            return False
        return dist(self._player, self._db.global_pos(L, self._player_t)) < self.MAYBE_NEAR_M

    # Game.log can write a jump's "arrived at final destination" line a few seconds after the jump really ended,
    # and its time comes from the game's clock, not this PC's. The /showlocation typed for you 1 s after the end
    # (or one you typed straight away) could then look older than the arrival: the map moved you to the jump's
    # guessed arrival spot above the place (some km off), dead-reckoned you from there, and flying on to the place
    # showed you going away from it until a second /showlocation.
    JUMP_LOG_LAG_S = 15

    def reading_after_jump(self, how, arrived_at):
        """Was your last /showlocation taken after the quantum jump that the log's arrival (how "jump", at
        arrived_at) is about? Then the reading is where you are, not the jump's guessed arrival spot."""
        if how != "jump" or not self._player_t:
            return False
        q = self._tracker.qt or {}
        selected = q.get("selected") or 0
        if self._player_t <= selected:
            return False                                   # taken before (or as) the jump started
        ended = getattr(self, "_tel_qt_arrived", 0) or 0   # telemetry saw the jump end (this PC's clock)
        if ended > selected:
            return self._player_t >= ended - 1
        return self._player_t >= arrived_at - self.JUMP_LOG_LAG_S

    def _play_tick(self, game_on, t):
        """Play time: this session started when Quantum first saw the game running; today's and all-time
        totals add up while it runs (kept in settings, saved about once a minute)."""
        pl = getattr(self, "_play", None)
        if pl is None:
            pl = self._play = {"since": None, "last": None, "saved": t}
        rec = self._settings.setdefault("play_time", {})
        day = time.strftime("%Y-%m-%d", time.localtime(t))
        if rec.get("day") != day:
            rec.update(day=day, today=0.0)
        if game_on:
            if not pl["since"]:
                pl["since"] = t
            if pl["last"] and 0 < t - pl["last"] < 30:          # a gap (asleep, hung) isn't play time
                dt = t - pl["last"]
                rec["today"] = float(rec.get("today") or 0) + dt
                rec["total"] = float(rec.get("total") or 0) + dt
            pl["last"] = t
            if t - pl["saved"] > 60:
                pl["saved"] = t
                self._save_settings()
        else:
            if pl["since"]:
                self._save_settings()
            pl["since"] = pl["last"] = None
        return {"since": pl["since"], "today": round(float(rec.get("today") or 0)), "total": round(float(rec.get("total") or 0))}

    def get_live(self):
        with self._lock:
            t = time.time()
            self._live_at = t
            game_on = self._game_on()
            if not game_on and self._player:
                # The game closed that reading is from the last session and you'll spawn somewhere else.
                self._player = self._player_t = self._player_sys = None
                self._last_fix = self._sys_override = None
            p, psys = self._player, self._player_sys
            ptime, approx = self._player_t, None
            cur = self._tracker.cur or {}
            # The log knows where you are and that's newer than your last /showlocation show you at
            # that place (approximate) until a real reading comes in. Keeps the route line drawn.
            spot, spot_at, how = self._log_spot(cur) if game_on else (None, 0, None)
            self._spot_now = (spot, spot_at, how)
            # Entering a city's zone or talking to its traffic control happens 10-15 km out: while telemetry still has
            # you flying (a live dead-reckoned estimate), that's where you are, not on the spaceport already.
            # Once the log's place has taken over for this arrival it keeps it: hovering and setting down, telemetry's
            # speed goes over and under the "flying" mark, and you flipped between the place and your last
            # /showlocation many km back, the map zooming in and out on every flip as it re-framed you.
            won = getattr(self, "_spot_won", None) == (spot, spot_at)
            if spot and (not p or spot_at > self._player_t) and not self.reading_after_jump(how, spot_at) \
                    and (won or not self._estimate_beats_log(how, t)):
                self._spot_won = (spot, spot_at)
                L = self._db.locations[spot]
                # A quantum jump to a city or outpost ends well above it (some 30 km over Lorville), not on it: put
                # you there, and the dead reckoning flies you down from it (api_telemetry._position_estimate)
                # Levski (built into Delamar, a stationary asteroid): there's no dead reckoning to fly you in (no
                # pole for the compass), and its traffic control and zone come in well before you're there. While
                # telemetry still has you flying, you're kept at the jump's arrival point off the rock rather than
                # put on Levski itself; once you've landed (or stopped), you're there.
                static = (L.body or "").lower() in getattr(self, "DR_STATIC_BODIES", ()) or (
                    L.kind == "surface" and hasattr(self, "_ground_stop") and not self._ground_stop(L))     # Grim HEX: above Yela
                off = how == "jump" or (static and how in ("log", "landed") and self._tel_flying(t))
                pos = self._db.qt_arrival_pos(L, t) if off else self._db.global_pos(L, t)
                p, psys, ptime, approx = pos, L.system, t, L.name
            # The log says you're in another system since then (you went through a gateway): you're at
            # the gateway on this side until a /showlocation says otherwise.
            w = self._tracker.where or {}
            wsys = w.get("system")
            if game_on and psys and wsys in nav_core.SYSTEMS and wsys != psys and (w.get("at") or 0) > (ptime or 0):
                came = next(iter(gateways._gate_names(self._db, wsys, psys)), None)
                L = self._db.locations.get(came) if came else None
                if L is not None:
                    p, psys, ptime, approx = self._db.global_pos(L, t), wsys, t, L.name
                    spot_at = w.get("at") or t
                # No gateway known between the two: keep the last reading on the map rather than dropping
                # you off it entirely. The log's system hints can be wrong (a contract or shop naming another
                # system), and a /showlocation you just typed must never make you disappear; if you really
                # did change systems, the next /showlocation (or the system picker) puts you right.
            if game_on:
                self._auto_arrive(cur)
                self._auto_trade_transit()
            self._prune_finished_tasks()
            self._ensure_gates(psys)
            stops = self._stops()
            names = [st["place"] for st in stops]
            live = {"now": t, "static_version": self._static_version, "wiki_down": netcache.wiki_down(), "photos_version": getattr(self, "_photos_version", 0), "route": names, "route_end": self._route_end_name(),
                    "squad_in": bool(self._sq_st().get("in")) if hasattr(self, "_sq_st") else False, "hangar": self._hangar_live() if game_on else None,
                    "spaceports": {v[0]: sp for sp, v in SPACEPORTS.items() if sp in self._db.locations},
                    "player": None, "next": None, "legs": [], "total": 0.0, "guide": None,
                    "contracts": [], "contracts_version": self._tracker.version,
                    "log": {"path": self._tracker.log_path, "status": self._tracker.status,
                            "clear_on_start": bool(self._settings.get("clear_log_on_start", True)),
                            "uex_token": bool(self._uex.token),
                            "game_running": self._tracker.game_running, "note": self._tracker.log_note,
                            "build": self._game_build() if self._tracker.build else self._settings.get("last_build"),
                            "cleared": self._log_cleared},
                    "where": self._tracker.where,
                    "social": self._social_badge(),
                    "dispatch": self._dsp_live(),                          # services: downed (offer a medic), on duty
                    "city_clock": {**self._clock_cfg(), "available": city_clock.AVAILABLE, "in_city": self._clock_city},
                    "kill_notice": self._kill_view(),
                    "nav_overlay": self._nav_view(),
                    "travel": self._travel_view(cur, t) if game_on else None,
                    "contacts": self._tracker.contacts_view() if game_on and self._settings.get("contacts_on", True) else [],
                    # the Onyx Facility you're in, from the location the game logs when you land there
                    "onyx_here": gamelog.onyx_name((self._tracker.where or {}).get("code")) if game_on else None,
                    "arrived": self._arrived_note if game_on else None, "game_off": not game_on,
                    "death_spot": self._settings.get("death_spot"),        # where you went down / died (api_telemetry)
                    # places Game.log has shown to have an armistice zone ("Entering Armistice Zone" as you got there)
                    "armistice_places": self._armistice_learn(game_on),
                    "play": self._play_tick(game_on, t),
                    "trade_ver": getattr(self, "_trade_changed", 0),
                    "telemetry": self._tel_live() if game_on else None}
            if p:
                body = self._db.body_near(p, psys)
                spot_how = how
                how = getattr(self, "_sys_how", None) or ("log", "", None)
                info = {"pos": p, "t": ptime, "age": t - (spot_at if approx else ptime), "system": psys, "body": None,
                        "sys_how": how[0], "sys_from": how[1], "sys_at": how[2],
                        # how the log put you there ("landed", "jump", "left", "log"): the status line words it
                        "approx": approx, "approx_how": spot_how if approx else None,
                        "fix_t": self._player_t}      # when your last /showlocation came in (t moves with log spots)
                if body:
                    local = body.to_local(p, ptime)
                    lat, lon, alt = body.lat_lon_alt(local)
                    info.update(body=body.name, lat=lat, lon=lon, alt=alt, local=local)
                live["player"] = info
                try:
                    live["player_est"] = self._position_estimate(info, p, psys, approx, t)
                except Exception as e:
                    print("position estimate:", e, flush=True)
                # Out on foot with telemetry on: remember whether the air there is breathable (Atmosphere.learn).
                try:
                    tel = live.get("telemetry") or {}
                    if info.get("age", 1e9) < 180 and self._atmo_store().learn(self._db, info, tel.get("actor"), tel.get("age")):
                        self._static_version += 1             # the planet's card shows it
                        self._queue_breath(info["body"])      # and everyone's, once others agree (Quantum server)
                except Exception as e:
                    print("atmosphere:", e, flush=True)
            tc = ptime if p else t   # evaluate at the moment of the reading (or now, for a logged arrival)
            live["legs"] = self._db.route_length(p, psys, names, tc)
            live["no_qt"] = self._no_qt_stops(names, p, psys, tc)
            live["total"] = sum(d for d in live["legs"] if d)
            if names:
                loc = self._db.locations[names[0]]
                pad = loc.pad if loc.pad != "unknown" else (getattr(self, "_community_pads", {}) or {}).get(loc.name) or (
                    services.pad_from(self._services[loc.name]["amenities"]) if loc.name in self._services else "unknown")
                nxt = {"name": loc.name, "pad": pad or "unknown", "body": loc.body, "system": loc.system}
                if p:
                    leg = self._db.leg(p, psys, loc, tc)
                    nxt.update(distance=leg.distance_m, heading=leg.heading_deg, surface=leg.surface_distance_m,
                               other_system=loc.system != psys)
                live["next"] = nxt
            if self._guide:
                live["guide"] = self._db.guidance(self._db.locations[self._guide], p, psys, tc)
            self._try_autocal()   # also when the log event arrives after the reading
            w = self._tracker.where or {}
            live["autoloc"] = {**self._sender.status(), "auto": self._auto_loc_cfg()}
            up = self._update
            if up and up.get("available") and up.get("version") != self._settings.get("skip_update"):
                live["update"] = {"version": up["version"], "stage": self._updater.progress().get("stage")}
            live["datarunner"] = {"shots": len(self._dr_shots), "seq": self._dr_seq, "job": self._dr_job.get("n"),
                                 "job_state": self._dr_job.get("state"),
                                 "has_secret": bool(self._dr_cfg().get("secret"))}
            gu = getattr(self, "_game_update", None) or self._settings.get("game_update")
            if gu:
                live["game_update"] = gu
            try:
                self._shop_check_purchases()
            except Exception as e:
                print("shopping purchases:", e, flush=True)
            sv = getattr(self, "_shop_ver", 0)
            cart = (self._settings.get("shopping") or {}).get("items") or []
            live["watch"] = self._watch_live()                 # price alerts (api_watch.py)
            live["shopping"] = {"ver": sv, "note": getattr(self, "_shop_note", None),
                                "count": sum(max(0, (e.get("qty") or 1) - (e.get("bought") or 0)) for e in cart)}
            if getattr(self, "_server_checked", None):           # the Quantum server, as last checked (see _watch_server)
                live["server"] = {"ok": self._server_ok, "error": self._server_error, "at": self._server_checked,
                                  "back": getattr(self, "_server_back_at", None),
                                  "down_since": getattr(self, "_server_down_since", None)}
            # Suspended or banned from community features by the moderation team: the server says so in every
            # social check-in ({until, reason}; until None = until it's lifted, i.e. banned). None when it isn't.
            so_state = (self._soc.get("state") or {}) if getattr(self, "_soc", None) else {}
            live["acct_block"] = so_state.get("suspended") if so_state.get("status") == "ok" else None
            if self._settings_note:
                live["settings_note"] = self._settings_note
            live["calibration"] = self._calibration
            live["day_measured"] = getattr(self, "_day_measured", None)
            live["calib_suggest"] = self._calib_suggestion()
            qq = self._tracker.qt or {}
            qsel = (qq.get("selected") or 0) if qq.get("arrived") else 0
            live["at_place"] = ({"name": self._tracker.place_for_code(w["code"]), "code": w["code"], "at": w.get("at")}
                                if w.get("code") and (w.get("at") or 0) >= qsel else None)   # not once you've jumped away
            self._fm_note_me(live.get("player"), (live.get("at_place") or {}).get("name"))   # for the Friend Map
            live["friends"] = self._fm_live()
            self._assign_turn_ins(p, psys, tc)
            live["contracts"] = self._contracts_view(p, psys, tc)
            live["stop_roles"], live["route_warning"] = self._stop_roles(stops, live["contracts"])
            return live

    # ------------------------------------------------------------ route tasks
    def _stops(self):
        """Consecutive tasks at the same place, merged into stops."""
        out = []
        for task in self._route:
            if out and out[-1]["place"] == task["place"]:
                out[-1]["tasks"].append(task)
            else:
                out.append({"place": task["place"], "tasks": [task]})
        return out

    def _hangar_live(self):
        """The game's last "Hangar Request Completed" (for Settings > Placards > open on hangar request):
        {at, place} with the place whose traffic control answered, when the log named it."""
        tr = self._tracker
        h = getattr(tr, "hangar_at", None)
        if not h:
            return None
        w = tr.where or {}
        try:
            wp = tr.place_for_code(w["code"]) if w.get("code") else None
        except Exception:
            wp = None
        return {"at": h, "place": wp if wp in self._db.locations else None}

    def _set_from_stops(self, stops):
        self._route = [task for st in stops for task in st["tasks"]]

    def _task_ids(self):
        return {t["task"] for t in self._route}

    # Stops Quantum adds itself so a route can cross systems: the gateway to fly to before each jump.
    GATE = "gate"           # the gateway you fly to and jump from
    GATE_IN = "gate-in"     # the gateway you come out at in the next system
    GATES = (GATE, GATE_IN)

    def _ensure_gates(self, start_sys=None):
        """Put a gateway stop before every change of system in the route (and before the first stop, if
        it's in another system from you), and take away ones no longer needed: after you've jumped, or
        when the stops around them changed. Returns True if the route changed."""
        before = [(t["place"], t["task"]) for t in self._route]
        tasks = [t for t in self._route if t["task"] not in self.GATES]
        if not tasks:
            self._route = []
            return bool(before)
        cur = start_sys or self._db.locations[tasks[0]["place"]].system
        out = []
        for t in tasks:
            L = self._db.locations.get(t["place"])
            if L is not None and L.system and cur and L.system != cur:
                hop_from = cur
                for g in gateways.gate_path(self._db, cur, L.system) or []:
                    if not out or out[-1]["place"] != g:
                        out.append({"place": g, "task": self.GATE})
                    came = gateways.arrival(self._db, g, hop_from)        # where the jump comes out
                    if came and came != t["place"]:
                        out.append({"place": came, "task": self.GATE_IN})
                    hop_from = gateways.leads_to(g)
            out.append(t)
            if L is not None and L.system:
                cur = L.system
        self._route = out
        if [(t["place"], t["task"]) for t in out] != before:
            self._save_settings()
            return True
        return False

    def _arrive_at(self, prev, system):
        """For route legs: where you come out in `system` after jumping at stop `prev` (a gateway)."""
        name = gateways.arrival(self._db, prev, self._db.locations[prev].system) if prev in self._db.locations else None
        loc = self._db.locations.get(name) if name else None
        return loc.pos if loc is not None and loc.pos is not None and loc.system == system else None

    def _prune_finished_tasks(self):
        """Drop contract tasks whose objective is done, failed or gone, and move tasks whose objective
        now resolves to a different place (e.g. after a marker was put on the right planet)."""
        keep, changed = [], False
        for t in self._route:
            if t["task"].startswith(self.TRADE):          # a trade run's buy or sell stop (api_trade.py)
                if not self._trade_task_wanted(t["task"]):
                    changed = True
                    continue
            elif t["task"] != "visit" and t["task"] not in self.GATES:
                cid, _, oid = t["task"].partition("|")
                c = self._tracker.get(cid)
                o = next((o for o in c.objectives if o.id == oid), None) if c else None
                if not o or o.status != "active" or c.status != "active" or not is_tracked(c):
                    changed = True
                    continue
                place = self._existing_place(o) or self._objective_place(c, o)
                if not place and need_item(o.text):     # turn-in emporium not placed yet
                    changed = True
                    continue
                if place and place != t["place"]:
                    t["place"], changed = place, True
            keep.append(t)
        if changed:
            self._route = keep
            self._drop_orphan_mission_stops()
            self._save_settings()

    def _drop_orphan_mission_stops(self):
        used = {t["place"] for t in self._route} | ({self._guide} if self._guide else set())
        for c in self._tracker.contracts.values():
            if not is_tracked(c):
                continue
            for o in c.objectives:
                if o.status == "active" and c.status == "active":
                    p = self._existing_place(o)
                    if p:
                        used.add(p)
        gone = [n for n, l in self._db.locations.items() if l.source == "mission" and n not in used]
        for n in gone:
            self._db.locations.pop(n)
        if gone:
            self._db.save()
            self._static_version += 1

    def _stop_roles(self, stops, contracts):
        """Per stop what you do there. Also flags a delivery planned before its pickup."""
        by_id = {c["id"]: c for c in contracts}
        roles, pos = [], {}
        for i, st in enumerate(stops):
            r = []
            for t in st["tasks"]:
                if t["task"] == "visit":
                    continue
                if t["task"] == self.GATE:
                    r.append({"kind": "gate", "to": gateways.leads_to(t["place"])})
                    continue
                if t["task"] == self.GATE_IN:
                    r.append({"kind": "gate-in", "from": gateways.leads_to(t["place"])})
                    continue
                if t["task"].startswith(self.TRADE):
                    rid, _, what = t["task"][len(self.TRADE):].partition("|")
                    run = next((x for x in self._runs() if x["id"] == rid), None)
                    if run:
                        r.append({"kind": what, "cargo": run.get("commodity") or "", "run": rid,
                                  "scu": run.get("units")})
                        pos[t["task"]] = i
                    continue
                cid, _, oid = t["task"].partition("|")
                c = by_id.get(cid)
                o = next((o for o in c["objectives"] if o["id"] == oid), None) if c else None
                if o:
                    og = o.get("cargo") or {}
                    r.append({"kind": o["kind"], "cargo": og.get("what") or c.get("subtitle", ""), "contract": cid,
                              "obj": oid, "scu": og.get("scu"), "label": o.get("label", "")})
                    pos[t["task"]] = i
            roles.append(r)
        warning = None
        for c in contracts:
            picks = [pos[f"{c['id']}|{o['id']}"] for o in c["objectives"] if o["kind"] == "pickup" and f"{c['id']}|{o['id']}" in pos]
            drops = [pos[f"{c['id']}|{o['id']}"] for o in c["objectives"] if o["kind"] == "dropoff" and f"{c['id']}|{o['id']}" in pos]
            if picks and drops and min(drops) < max(picks):
                warning = f"{c.get('subtitle') or c['name']} is delivered before it's picked up. Plan the route to fix the order."
        for r in self._runs():
            a, b = pos.get(f"{self.TRADE}{r['id']}|buy"), pos.get(f"{self.TRADE}{r['id']}|sell")
            if a is not None and b is not None and b < a:
                warning = f"{r.get('commodity') or 'A trade route'} is sold before it's bought. Plan the route to fix the order."
        return roles, warning

    # ------------------------------------------------------------ contract helpers
    def _existing_place(self, o):
        """A route-able place name for an objective, without creating anything."""
        loc = o.get("location") if isinstance(o, dict) else o.location
        marker = o.get("marker") if isinstance(o, dict) else o.marker
        if loc and loc in self._db.locations:
            return loc
        if marker:
            for l in self._db.locations.values():
                if l.source == "mission" and l.body == marker.get("body") and dist(l.pos, marker["pos"]) < 50:
                    return l.name
        return None

    def _objective_global(self, o, t):
        place = self._existing_place(o)
        if place:
            loc = self._db.locations[place]
            return self._db.global_pos(loc, t), loc.system, loc
        m = o.get("marker")
        if m and not m.get("body"):                     # rest stop at a Lagrange point global position
            loc = Location("marker", "space", tuple(m["pos"]), None, system=m["system"])
            return loc.pos, m["system"], loc
        if m and m["body"] in self._db.bodies:
            b = self._db.bodies[o["marker"]["body"]]
            loc = Location("marker", "surface", tuple(o["marker"]["pos"]), b.name, system=b.system)
            return b.to_global(loc.pos, t), b.system, loc
        return None, None, None

    def _emporium_pos(self, name, t):
        """Where a Wikelo emporium is its own position once placed, else its planet's (good enough to
        tell which one is closest)."""
        L = self._db.locations.get(name)
        if L:
            return self._db.global_pos(L, t)
        b = self._db.bodies.get(gateways.near_body(name) or "")
        return b.center if b else None

    def _assign_turn_ins(self, p, psys, t):
        """Collection contracts (Wikelo) can be handed in at any emporium: pick the one closest to you,
        unless you chose one. The choice sticks, so the route doesn't jump around as you fly."""
        emp = gateways.WIKELO
        for c in list(self._tracker.contracts.values()):
            if c.status != "active" or not is_collection(c) or not is_tracked(c):
                continue
            changed = False
            for o in c.objectives:        # you typed a shop as the item's place that's where you get it
                if need_item(o.text) and o.location and o.location not in emp and o.found == "manual":
                    self._tracker.set_item_source(c.id, o.id, o.location)
                    o.location, o.found, changed = None, "", True
            choice = c.turn_in if c.turn_in in emp else None
            if not choice and p:
                ref = p if psys == "Stanton" else (
                    self._db.locations["Pyro Gateway"].pos if "Pyro Gateway" in self._db.locations else p)
                ranked = [(dist(g, ref), n) for n in emp if (g := self._emporium_pos(n, t))]
                if ranked:
                    choice = min(ranked)[1]
                    self._tracker.set_turn_in(c.id, choice, "nearest")
            target = choice if choice in self._db.locations else None   # placed ones only are routable
            for o in c.objectives:
                if need_item(o.text) and o.status == "active" and o.location != target:
                    o.location, o.found, changed = target, ("turnin" if target else ""), True
            if changed:
                with self._tracker.lock:
                    self._tracker._changed()
        self._prune_finished_tasks()

    def set_turn_in(self, cid, place):
        with self._lock:
            if place not in gateways.WIKELO:
                return {"ok": False, "error": "Pick one of the Wikelo Emporiums"}
            self._tracker.set_turn_in(cid, place, "manual")
            return {"ok": True}

    def set_item_source(self, cid, oid, place):
        with self._lock:
            if place and place not in self._db.locations:
                return {"ok": False, "error": "Pick a place from the suggestions"}
            ok = self._tracker.set_item_source(cid, oid, place or None)
            if ok:
                self._prune_finished_tasks()
            return {"ok": ok} if ok else {"ok": False, "error": "That item isn't open any more"}

    # ---- Which places have an armistice zone. The card (risk.js) goes by the kind of place: cities, stations and
    # gateways do, outposts don't, plus a few known exceptions. Some outposts do have one (Rayari Deltana Research
    # Outpost on microTech), and the game says so as you arrive: "Entering Armistice Zone - Combat Prohibited" in
    # Game.log. The place you then land at (the log's location), or the one nearest your next /showlocation (within
    # 2 km), is remembered as having one, in settings.json ("armistice_places", kept in your backup).
    ARM_NEAR_M = 2000
    ARM_WAIT_S = 900

    def _armistice_learn(self, game_on=True):
        known = self._settings.get("armistice_places")
        if not isinstance(known, dict):
            known = {}
        tr = self._tracker
        arm = getattr(tr, "armistice", None)
        if game_on and arm and arm[0] and getattr(self, "_arm_done", None) != arm[1] and time.time() - arm[1] < self.ARM_WAIT_S:
            place = None
            cur = tr.cur or {}
            if cur.get("place") and (cur.get("at") or 0) >= arm[1] - 120 and cur["place"] in self._db.locations:
                place = cur["place"]
            elif self._player is not None and (self._player_t or 0) >= arm[1] - 60:
                try:
                    body = self._db.body_near(self._player, self._player_sys)
                    here = body.to_local(self._player, self._player_t) if body else self._player
                    best = None
                    for L in self._db.locations.values():
                        if L.pos is None or L.system != self._player_sys or (L.body or None) != (body.name if body else None):
                            continue
                        if L.source == "user" or L.category == "mission":
                            continue                      # your own waypoints and contract stops aren't places
                        d = dist(L.pos, here)
                        if d < self.ARM_NEAR_M and (best is None or d < best[0]):
                            best = (d, L.name)
                    place = best[1] if best else None
                except Exception:
                    place = None
            if place:
                self._arm_done = arm[1]
                if place not in known:
                    known[place] = int(arm[1])
                    self._settings["armistice_places"] = known
                    L = self._db.locations.get(place)
                    entry = {"place": place, "system": getattr(L, "system", None) or self._player_sys,
                             "build": str(self._game_build() or ""), "how": "landed" if tr.cur.get("place") == place else "near"}
                    self._settings.setdefault("armistice_unsent", {})[place] = entry
                    self._save_settings()
                    self._send_armistice(entry)
        # With what the Quantum server says. Which wins: its admin page > players' Game.log reports (yours, or enough
        # players' agreed) > the Star Citizen Wiki > the card's guess by the kind of place (risk.js)
        sh = getattr(self, "_arm_shared", None) or {}
        s_yes = {p for p, v in (sh.get("set") or {}).items() if v.get("status") == "yes"}
        s_no = {p for p, v in (sh.get("set") or {}).items() if v.get("status") == "no"}
        players = set(known) | set(sh.get("places") or {})
        wiki = sh.get("wiki") or {}
        w_yes = {p for p, v in wiki.items() if v is True}
        w_no = {p for p, v in wiki.items() if v is False}
        yes = (s_yes | players | w_yes) - s_no
        no = s_no | (w_no - s_yes - players)
        return {"yes": sorted(yes), "no": sorted(no)}

    def _send_armistice(self, entry):
        """Send one place to the Quantum server (once you're signed in): kept in settings until it has it."""
        user = self._dr_cfg().get("username") or (self._dr_cfg().get("uex_user") or {}).get("username")
        if not user or not getattr(self, "_community", None) or not self._community.url:
            return

        def done(answered):
            waiting = self._settings.get("armistice_unsent") or {}
            if answered and waiting.get(entry["place"]) is entry:
                waiting.pop(entry["place"], None)
                self._save_settings()
        self._community.post_armistice(dict(entry, username=user.lower()), on_done=done)

    def _sync_armistice_once(self):
        """Places the server knows have an armistice zone (or set not to have one), for the place cards."""
        for e in list((self._settings.get("armistice_unsent") or {}).values()):
            self._send_armistice(e)
        r = self._community.armistice()
        if r is not None:
            self._arm_shared = r

    def contract_wiki(self, cid):
        """The Star Citizen Wiki's details for one of your contracts: payout range, reputation, cargo and
        the places the mission can use. {ok, found, info, provider} (found False when the wiki doesn't have it).
        provider: who gave it, for the rep window on its card (_contract_provider); there with the wiki down too."""
        c = next((x for x in self._tracker.snapshot() if x["id"] == cid), None)
        if not c:
            return {"ok": False, "error": "That contract isn't in the log any more"}
        try:
            info = self._missions.lookup(c.get("code"), c.get("name"), c.get("system"))
        except Exception:
            return {"ok": False, "error": "The Star Citizen Wiki couldn't be reached. Try again in a minute",
                    "provider": self._contract_provider(c, None)}
        if info and info.get("mine"):
            # a mining contract with no markers: its record says what each objective mines (api_contracts)
            try:
                oids = [o["id"] for o in c["objectives"] if o.get("free") and not (o["free"].get("what"))]
                if oids:
                    self._apply_mine_info(cid, oids, info)
            except Exception:
                watcher_mod.log_error("mining objectives")
        return {"ok": True, "found": bool(info), "info": info, "provider": self._contract_provider(c, info)}

    def _contract_provider(self, c, info):
        """Who a contract is from: {name, faction, type, rep: [{faction, scope, amount}]}, or None when nothing says.
        The game files first (the Rep Tracker counts a finished contract from the same record, so what's shown is what
        will be added), else what the wiki has (info)."""
        try:
            files = getattr(getattr(self, "_files", None), "contracts", None)
            _uid, m = files.find(c.get("code"), c.get("name")) if files else (None, None)
            m = (self._adagio_claim(m) or m) if m else (info or {})
            rows = [r for r in m.get("rep") or [] if isinstance(r, dict) and r.get("faction")]
            rep = [{k: r.get(k) for k in ("faction", "scope", "amount")} for r in rows if r.get("amount")]
            fac = (rep[0] if rep else rows[0])["faction"] if rows else m.get("faction")
            name, _note = self._mission_giver(dict(m, faction=fac))
            if not fac and name in ("Unknown employer", "Bounty issuers", "Local contractors"):
                return None
            return {"name": name, "faction": fac, "type": m.get("type"), "rep": rep}
        except Exception:
            watcher_mod.log_error("contract provider")
            return None

    def _contracts_view(self, p, psys, tc):
        view = self._tracker.snapshot()
        for c in view:
            ids = self._task_ids()
            for o in c["objectives"]:
                o["place"] = self._existing_place(o)
                o["in_route"] = f"{c['id']}|{o['id']}" in ids
                if not o.get("location") and (c["id"], o["id"]) in self._obj_suggest:
                    o["suggest"] = self._obj_suggest[(c["id"], o["id"])]
            tr = c.get("tracking")
            if not tr or c["status"] != "active":
                continue
            # "Out for delivery" comes from you: a route set in game to the drop-off (Game.log), Guide on
            # the drop-off here, or the "Out for delivery" button. Moving away from the elevator doesn't.
            # How far is the drop-off?
            drop = next((o for o in c["objectives"] if o["kind"] == "dropoff" and o["status"] == "active"), None)
            if drop:
                tr["dest"] = drop["place"] or drop["location"]
                if p:
                    g, sysname, loc = self._objective_global(drop, tc)
                    if loc is not None:
                        leg = self._db.leg(p, psys, loc, tc)
                        tr["to_go"] = leg.surface_distance_m if leg.surface_distance_m is not None else leg.distance_m
                        tr["other_system"] = sysname != psys
        return view

    def _precedence(self):
        """Task pairs (pickup, drop-off) of the same contract: the pickup must come first."""
        ids = self._task_ids()
        pairs = []
        for c in self._tracker.snapshot():
            if c["status"] != "active":
                continue
            picks = [f"{c['id']}|{o['id']}" for o in c["objectives"] if o["kind"] == "pickup" and o["status"] == "active"]
            drops = [f"{c['id']}|{o['id']}" for o in c["objectives"] if o["kind"] == "dropoff" and o["status"] == "active"]
            pairs += [(a, b) for a in picks if a in ids for b in drops if b in ids]
        for r in self._runs():                           # trade runs: buy before you sell
            a, b = f"{self.TRADE}{r['id']}|buy", f"{self.TRADE}{r['id']}|sell"
            if a in ids and b in ids:
                pairs.append((a, b))
        return pairs

    def _order_kept(self, added=0):
        """Plan the route without reordering it: the tasks stay in your order, the `added` ones at the end
        (just queued from contracts) are put in their shortest order from your last stop, a drop-off that comes
        before its own pickup is moved to just after it, and the gateways are put back. -> (names, legs)"""
        now = time.time()
        self._route = [t for t in self._route if t["task"] not in self.GATES]
        if not self._route:
            return [], []
        here = self._where_now(now)
        first = self._db.locations[self._route[0]["place"]]
        start, ssys = here if here else (self._db.global_pos(first, now), first.system)
        n_new = max(0, min(int(added or 0), len(self._route)))
        keep, new = self._route[:len(self._route) - n_new], self._route[len(self._route) - n_new:]
        if len(new) > 1:
            if keep:
                L = self._db.locations[keep[-1]["place"]]
                s0, sys0 = self._db.global_pos(L, now), L.system
            else:
                s0, sys0 = start, ssys
            keys = [f"{i}:{t['task']}" for i, t in enumerate(new)]
            place_of = {k: t["place"] for k, t in zip(keys, new)}
            by_task = {t["task"]: k for k, t in zip(keys, new) if t["task"] != "visit"}
            prec = [(by_task[a], by_task[b]) for a, b in self._precedence() if a in by_task and b in by_task]
            try:
                order = self._db.optimize(s0, sys0, keys, now, prec, place_of=place_of)
                task_of = dict(zip(keys, new))
                new = [task_of[k] for k in order]
            except Exception as e:
                print("plan (new stops):", e, flush=True)
        route = keep + new
        for a, b in self._precedence():                  # a drop-off you dragged above its pickup
            ia = next((i for i, t in enumerate(route) if t["task"] == a), None)
            ib = next((i for i, t in enumerate(route) if t["task"] == b), None)
            if ia is not None and ib is not None and ib < ia:
                t = route.pop(ib)
                route.insert(ia, t)                      # ia shifted down by one: lands just after the pickup
        self._route = route
        self._pin_end()                                  # your ending location stays last
        self._ensure_gates(ssys)
        names = [st["place"] for st in self._stops()]
        legs = self._db.route_length(start if here else None, ssys, names, now)
        return names, legs

    # ---- the route's ending location (right-click a stop > Set as ending location). It stays the last stop
    # whatever Optimize, Plan route or adding stops would do; dragging it away from the end, removing it or
    # reaching it lets go. Kept in settings.json as "route_end".
    def _route_end_name(self):
        end = self._settings.get("route_end")
        if not end or end not in self._db.locations or not any(t["place"] == end for t in self._route):
            if end:
                self._settings.pop("route_end", None)
            return None
        return end

    def _end_tail(self):
        """The tasks of the route's ending location (its last visit, when it's in the route more than once), to
        keep at the end. A pickup there whose drop-off is somewhere else stays put (the drop-off must follow it)."""
        end = self._route_end_name()
        if not end:
            return []
        stops = self._stops()
        last = next((st for st in reversed(stops) if st["place"] == end), None)
        if not last:
            return []
        ids = {t["task"] for t in last["tasks"]}
        prec = self._precedence()
        return [t for t in last["tasks"] if t["task"] not in self.GATES
                and not any(a == t["task"] and b not in ids for a, b in prec)]

    def _pin_end(self):
        """Move the ending location's tasks to the end of the route (no-op without one)."""
        tail = self._end_tail()
        if not tail:
            return
        keep = {id(t) for t in tail}
        self._route = [t for t in self._route if id(t) not in keep] + tail

    def set_route_end(self, name=None):
        """Right-click a stop > Set as ending location (name), or Clear ending location (None)."""
        with self._lock:
            if not name:
                self._settings.pop("route_end", None)
            else:
                if not any(t["place"] == name for t in self._route):
                    return {"ok": False, "error": "That place isn't in your route"}
                self._settings["route_end"] = name
                self._pin_end()
                self._ensure_gates(self._player_sys)
            self._save_settings()
            return {"ok": True, "end": self._route_end_name()}

    def _optimize_tasks(self):
        """Reorder the tasks. Each task is a node (its place's position) tasks at the same place are
        zero distance apart, so they end up together unless a revisit is genuinely needed."""
        now = time.time()
        self._route = [t for t in self._route if t["task"] not in self.GATES]
        if not self._route:
            return [], []
        first = self._db.locations[self._route[0]["place"]]
        here = self._where_now(now)
        start, ssys = here if here else (self._db.global_pos(first, now), first.system)
        # A trip that ends back where it went before (Lorville → Teasa → Hurston → Lorville): the stops you visit at
        # the same place are zero apart, so the optimizer put the two Lorvilles side by side and the last stop
        # vanished into the first. The return is kept as the last stop; only the stops before it are reordered.
        tail = self._end_tail() or self._end_kept()        # your ending location, else a return to the start
        keep_ids = {id(t) for t in tail}
        body = [t for t in self._route if id(t) not in keep_ids]
        keys = [f"{i}:{t['task']}" for i, t in enumerate(body)]
        place_of = {k: t["place"] for k, t in zip(keys, body)}
        by_task = {t["task"]: k for k, t in zip(keys, body) if t["task"] != "visit"}
        prec = [(by_task[a], by_task[b]) for a, b in self._precedence() if a in by_task and b in by_task]
        order = self._db.optimize(start, ssys, keys, now, prec, place_of=place_of) if keys else []
        task_of = dict(zip(keys, body))
        self._route = [task_of[k] for k in order] + tail
        self._ensure_gates(ssys)
        names = [st["place"] for st in self._stops()]
        legs = self._db.route_length(start if here else None, ssys, names, now)
        return names, legs

    def _end_kept(self):
        """The last stop's own visits, when it's a return to a place earlier in the route (not the stop just before
        it): those stay the trip's end when Optimize reorders. -> the tasks to keep at the end ([] for none)"""
        stops = self._stops()
        if len(stops) < 3:
            return []
        last = stops[-1]
        if not any(st["place"] == last["place"] for st in stops[:-1]):
            return []
        tail = []
        for t in reversed(last["tasks"]):              # your own visits only: contract tasks keep their pickup rules
            if t["task"] != "visit":
                break
            tail.insert(0, t)
        return tail

    def _where_now(self, t):
        """Where you are now, for planning a route from: (global position, system) or None. The newest of what
        Quantum knows: the place the log puts you at (landed at Teasa Spaceport, docked, arrived by quantum) when
        that's newer than your last /showlocation, else your position estimated from it (flying), else the reading
        itself. Planning used to start from the last /showlocation alone, however old: after flying to Teasa without
        typing one, the pickups at Teasa were put at the end and you had to come back for them."""
        if not self._game_on():
            return (self._player, self._player_sys) if self._player else None
        spot, spot_at, how = getattr(self, "_spot_now", None) or (None, 0, None)
        if not spot:
            spot, spot_at, how = self._log_spot(self._tracker.cur or {})
        L = self._db.locations.get(spot or "")
        if L is not None and L.pos is not None and spot_at and spot_at > (self._player_t or 0):
            pos = self._db.qt_arrival_pos(L, t) if how == "jump" else self._db.global_pos(L, t)
            return pos, L.system
        if self._player:
            try:
                dr, _ = self._dr_objs()
                e = dr.estimate(t)
                if e and e["body"] in self._db.bodies:
                    return self._db.bodies[e["body"]].to_global(e["local"], t), self._player_sys
            except Exception:
                pass
            return self._player, self._player_sys
        return None

    def _atmo_store(self):
        a = getattr(self, "_atmo", None)
        if a is None:
            from planner.atmosphere import Atmosphere
            a = self._atmo = Atmosphere(HERE / "atmosphere.json",
                                        files=(RES / "atmosphere_bodies.json", HERE / "atmosphere_bodies.json"))
        return a

    # ---- breathability, crowd-sourced like alignments (planner/atmosphere.py, server /v1/breathability)
    def _queue_breath(self, body):
        """A new reading of a body's air (Atmosphere.learn): keep it until the server has it, then send it."""
        s = self._atmo_store().seen.get(body)
        build = self._game_build()
        b = self._db.bodies.get(body)
        if not s or not build or not b:
            return
        entry = {"body": body, "system": b.system, "build": str(build), "breathable": bool(s["breathable"]),
                 "pressure": s.get("pressure"), "temp": s.get("temp"), "alt": s.get("alt_m")}
        self._settings.setdefault("breath_unsent", {})[body] = entry
        self._save_settings()
        self._send_breath(entry)

    def _send_breath(self, entry):
        user = self._dr_cfg().get("username") or (self._dr_cfg().get("uex_user") or {}).get("username")
        if not user or not self._community.url:
            return                                          # sent once you've signed in

        def done(answered):
            waiting = self._settings.get("breath_unsent") or {}
            if answered and waiting.get(entry["body"]) is entry:
                waiting.pop(entry["body"], None)
                self._save_settings()
        self._community.post_breath(dict(entry, username=user.lower()), on_done=done)

    def _resend_breath(self):
        """Readings the server hasn't got yet (only this game build's: an older one could be out of date)."""
        build = self._game_build()
        waiting = self._settings.get("breath_unsent") or {}
        from planner.atmosphere import CONFIRMED
        stale = [k for k, e in waiting.items() if (build and str(e.get("build")) != str(build))
                 or (isinstance(CONFIRMED.get(k), bool) and bool(e.get("breathable")) != CONFIRMED[k])]     # a glitch reading: not sent
        for k in stale:
            waiting.pop(k, None)
        if stale:
            self._save_settings()
        for e in list(waiting.values()):
            self._send_breath(e)

    def _sync_breath_once(self):
        """What everyone's readings agree on, from the Quantum server: the cards' confirmed answers."""
        r = self._community.breathability()
        if r is None:
            return
        a = self._atmo_store()
        changed = a.set_admin(r.get("set"))                 # set by hand on the server's admin page
        if a.set_community(r["agreed"], r["waiting"]) or changed:
            with self._lock:
                self._static_version += 1

    # ------------------------------------------------------------ route
    def add_stops(self, names, repeat=False):
        """Add places to the end of the route. With repeat, a place already in the route is added again
        (Area 18 > Baijini Point > New Babbage > Baijini Point), unless it would come straight after
        itself, which is the same stop. Without it (trade-route and contract buttons), places already in
        the route are left where they are. -> {ok, added, skipped}"""
        with self._lock:
            have = {t["place"] for t in self._route}
            added, skipped = [], []
            for n in names:
                if n not in self._db.locations:
                    continue
                last = next((t["place"] for t in reversed(self._route) if t["task"] not in self.GATES), None)
                if (n in have and not repeat) or n == last:
                    skipped.append(n)
                    continue
                self._route.append({"place": n, "task": "visit"})
                have.add(n)
                added.append(n)
            self._pin_end()                              # new stops go before your ending location
            self._ensure_gates(self._player_sys)
            self._save_settings()
            return {"ok": True, "added": added, "skipped": skipped}

    def set_route(self, names):
        with self._lock:
            self._route = [{"place": n, "task": "visit"} for n in names if n in self._db.locations]
            self._ensure_gates(self._player_sys)
            self._save_settings()

    def move_stop(self, frm, to):
        """Drag and drop in the route list: move stop `frm` to position `to`."""
        with self._lock:
            stops = self._stops()
            if 0 <= frm < len(stops) and 0 <= to < len(stops):
                st = stops.pop(frm)
                stops.insert(to, st)
                self._set_from_stops(stops)
                end = self._route_end_name()
                real = [x for x in stops if not all(t["task"] in self.GATES for t in x["tasks"])]
                if end and real and real[-1]["place"] != end:
                    self._settings.pop("route_end", None)   # you've dragged it (or past it): your order wins
                self._ensure_gates(self._player_sys)
                self._save_settings()
            return {"ok": True}

    def remove_stop(self, index):
        with self._lock:
            stops = self._stops()
            if 0 <= int(index) < len(stops):
                gone = stops[int(index)]
                if all(t["task"] in self.GATES for t in gone["tasks"]):
                    return {"ok": False, "error": "That gateway is how the route gets to the next system. "
                                                  "Remove the stops after it instead"}
                stops.pop(int(index))
                self._set_from_stops(stops)
                self._ensure_gates(self._player_sys)
                self._save_settings()
            return {"ok": True}

    def remove_place(self, name):
        with self._lock:
            self._route = [t for t in self._route if t["place"] != name]
            self._save_settings()
            return {"ok": True}

    def clear_route(self):
        with self._lock:
            self._route = []
            self._settings.pop("route_end", None)
            self._save_settings()

    def arrived(self):
        with self._lock:
            stops = self._stops()
            if stops:
                self._set_from_stops(stops[1:])
            self._save_settings()

    def _contracts_missing_places(self, every=False):
        """Contracts in your route (every: all active ones) with a pickup or drop-off the game log didn't give a place
        for. Planning the route without it would leave that stop out, so it's asked for first:
        [{cid, oid, contract, kind, label, suggest}]."""
        in_route = {t["task"].partition("|")[0] for t in self._route if "|" in t["task"]}
        out = []
        for c in self._tracker.contracts.values():
            if c.status != "active" or (c.id not in in_route and not every) or not is_tracked(c):
                continue
            for o in c.objectives:
                if o.status != "active" or o.kind not in ("pickup", "dropoff") or need_item(o.text):
                    continue
                if (o.location and o.location in self._db.locations) or o.marker:
                    continue
                out.append({"cid": c.id, "oid": o.id, "contract": c.name, "kind": o.kind, "label": o.text or o.kind,
                            "suggest": list(self._obj_suggest.get((c.id, o.id)) or [])})
        return out

    def optimize_route(self, force=False):
        with self._lock:
            if not self._route:
                return {"ok": False, "error": "Add some stops first"}
            missing = [] if force else self._contracts_missing_places()
            if missing:
                n = len(missing)
                return {"ok": False, "missing": missing,
                        "error": f"{n} contract {'stop has' if n == 1 else 'stops have'} no location yet: the game log didn't "
                                 f"say where. Set {'it' if n == 1 else 'them'} in Contracts first, then plan the route"}
            before = sum(d for d in self.get_live()["legs"] if d)
            tail = self._end_tail() or self._end_kept()
            _, legs = self._optimize_tasks()
            self._save_settings()
            return {"ok": True, "saved": before - sum(d for d in legs if d),
                    "kept_end": tail[0]["place"] if tail else None}

    def _add_contract_tasks(self, c, oid=None):
        """Queue one task per active objective (pickups first). Returns how many were added."""
        ids, added = self._task_ids(), 0
        if not is_tracked(c):
            return 0
        order = {"pickup": 0, "goto": 1, "combat": 1, "dropoff": 2}
        for o in sorted(c.objectives, key=lambda o: order.get(o.kind, 1)):
            if o.status != "active" or (oid is not None and o.id != oid):
                continue
            tid = f"{c.id}|{o.id}"
            if tid in ids:
                continue
            place = self._objective_place(c, o)
            if place:
                self._route.append({"place": place, "task": tid})
                added += 1
        return added

    def _no_qt_stops(self, names, p, psys, t):
        """Route stops you can't quantum to: no marker of their own (an Onyx Facility, a cave, a derelict).
        For each: the nearest quantum markers to jump to first and how far you fly from there, or that an
        active contract puts a marker on it (the game gives mission sites one while you have the job)."""
        out, texts = {}, None
        for n in dict.fromkeys(names):
            loc = self._db.locations.get(n)
            if not loc or loc.qt or classify(loc.name, loc.category) in ("om", "station", "city", "lpoint", "jump"):
                continue
            if texts is None:
                texts = [" ".join([c.name] + [o.text for o in c.objectives]).lower()
                         for c in self._tracker.contracts.values() if c.status == "active"]
            if any(n.lower() in tx for tx in texts):
                out[n] = {"contract": True}
                continue
            g = self._db.guidance(loc, p, psys, t)
            a0 = (g.get("approach") or [None])[0]
            if a0 and min(x for x in (a0.get("straight"), a0.get("ground"), 1e9) if x is not None) < 250:
                continue                                 # a marker right on it (the same place listed twice)
            out[n] = {"approach": [{k: a.get(k) for k in ("name", "ground", "straight", "heading", "orbit")}
                                   for a in g.get("approach", [])[:2]],
                      "closer": g.get("ground") is not None and bool(g.get("approach")) and g["ground"] < g["approach"][0]["ground"]}
            try:                                         # over its planet or moon already: from where you are now
                here = self._nav_from_here(loc, time.time())
                if here:
                    out[n]["here"] = here
            except Exception as e:
                print("nav from here:", e, flush=True)
        return out

    def plan_route(self, include_contracts=True, force=False):
        """Order the trip for the shortest distance that still collects each cargo before delivering it.
        With include_contracts, every active contract's pickups and drop-offs are added first. Refused while a
        contract's pickup or drop-off has no place yet (see _contracts_missing_places)."""
        with self._lock:
            added = 0
            missing = [] if force else self._contracts_missing_places(every=include_contracts)
            if missing:
                n = len(missing)
                return {"ok": False, "missing": missing,
                        "error": f"{n} contract {'stop has' if n == 1 else 'stops have'} no location yet: the game log didn't "
                                 f"say where. Set {'it' if n == 1 else 'them'} in Contracts first, then plan the route"}
            self._assign_turn_ins(self._player, self._player_sys, time.time())
            if include_contracts:
                for c in list(self._tracker.contracts.values()):
                    if c.status == "active":
                        added += self._add_contract_tasks(c)
            if not self._route:
                return {"ok": False, "error": "Nothing to plan yet. Accept a contract or add some stops"
                        if include_contracts else "Add some stops first, or plan from the Contracts tab"}
            # Plan route keeps your order: only Optimize reorders the stops you've placed. (It used to optimize
            # the whole list every time, moving stops you'd dragged where you wanted them.) Stops it just added
            # from contracts go after yours, in their shortest order; pickups still come before their drop-offs.
            names, legs = self._order_kept(added)
            self._guide = None       # you're starting a route: an earlier Guide me target no longer comes before it
            bodies = []
            for n in names:
                l = self._db.locations[n]
                key = l.body or f"space ({l.system})"
                if not bodies or bodies[-1] != key:
                    bodies.append(key)
            self._save_settings()
            return {"ok": True, "added": added, "stops": len(names), "total": sum(d for d in legs if d),
                    "legs": legs, "bodies": bodies, "from_ship": self._where_now(time.time()) is not None,
                    "revisits": len(names) - len(set(names)),
                    "jumps": sum(1 for a, b in zip(names, names[1:])
                                 if self._db.locations[a].system != self._db.locations[b].system)}

    # ------------------------------------------------------------ waypoints & places
    def save_waypoint(self, name, notes="", pinned=True, pad="unknown", icon=""):
        with self._lock:
            name = (name or "").strip()
            if not name:
                return {"ok": False, "error": "Give the waypoint a name"}
            if not self._player:
                return {"ok": False, "error": "No position yet. Type /showlocation in game chat first"}
            loc = self._db.capture(name, self._player, self._player_t, self._player_sys, pad, notes, pinned,
                                   str(icon or "")[:80])
            self._db_changed()
            return {"ok": True, "name": loc.name, "body": loc.body}

    # ---- coordinates typed into the map's search
    # Either the game's own /showlocation numbers ("x:-18930539540 y:-2610158765 z:0", "-18930539540, -2610158765, 0":
    # meters from the system's star, the same frame Quantum reads from the clipboard), or a spot on a planet or moon
    # by latitude and longitude ("Daymar 12.5, -40.2", "Hurston lat 10 lon -20"), at ground level.
    _COORD_NUM = r"(-?\d[\d,]*(?:\.\d+)?(?:[eE][-+]?\d+)?|-?\.\d+)"

    def _parse_coords(self, text, system=None):
        text = str(text or "").strip()
        if not text:
            return None
        xyz = nav_core.parse_showlocation(text) or gamelog.text_coords(text)
        if not xyz:
            nums = re.findall(self._COORD_NUM, text)
            rest = re.sub(self._COORD_NUM, " ", text)
            # three bare numbers and nothing else ("1.2e10 -3.4e9 50267"); big enough to be in space
            if len(nums) == 3 and not re.search(r"[a-z]", rest, re.I):
                try:
                    v = [float(n.replace(",", "")) for n in nums]
                except ValueError:
                    v = None
                if v and math.sqrt(sum(a * a for a in v)) > 1e6:
                    xyz = v
        if xyz:
            pos = tuple(float(a) for a in xyz)
            sys_ = self._db.guess_system(pos, system if system in SYSTEMS else None)
            return {"pos": pos, "system": sys_, "how": "xyz"}
        # A planet or moon's name, then latitude and longitude
        m = re.match(r"^\s*(.+?)\s*[:,]?\s*(?:lat(?:itude)?\s*[:=]?\s*)?" + self._COORD_NUM
                     + r"\s*°?\s*[NS]?\s*[,;/ ]\s*(?:lon(?:g|gitude)?\s*[:=]?\s*)?" + self._COORD_NUM + r"\s*°?\s*[EW]?\s*$",
                     text, re.I)
        if not m:
            return None
        key = re.sub(r"[^a-z0-9]", "", m.group(1).lower())
        b = next((b for b in self._db.bodies.values() if b.kind != "star" and b.radius_m > 0
                  and re.sub(r"[^a-z0-9]", "", b.name.lower()) == key
                  and (not system or b.system == system)), None) or \
            next((b for b in self._db.bodies.values() if b.kind != "star" and b.radius_m > 0
                  and re.sub(r"[^a-z0-9]", "", b.name.lower()) == key), None)
        if not b:
            return None
        try:
            lat, lon = float(m.group(2).replace(",", "")), float(m.group(3).replace(",", ""))
        except ValueError:
            return None
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            return None
        la, lo, r = math.radians(lat), math.radians(lon), b.radius_m
        local = (-r * math.cos(la) * math.sin(lo), r * math.cos(la) * math.cos(lo), r * math.sin(la))
        return {"pos": b.to_global(local, time.time()), "system": b.system, "how": "latlon", "body": b.name,
                "lat": lat, "lon": lon}

    def coords_find(self, text, system=None):
        """What typed coordinates point at: {ok, system, body, lat, lon, alt, nearest: [{name, dist}], label}
        or {ok: False} when the text isn't coordinates."""
        with self._lock:
            c = self._parse_coords(text, system)
            if not c:
                return {"ok": False}
            t = time.time()
            pos, sys_ = c["pos"], c["system"]
            b = self._db.bodies.get(c.get("body")) if c.get("body") else self._db.body_near(pos, sys_)
            out = {"ok": True, "system": sys_, "body": b.name if b else None, "how": c["how"]}
            if b:
                lat, lon, alt = b.lat_lon_alt(b.to_local(pos, t))
                out.update(lat=round(lat, 4), lon=round(lon, 4), alt=round(alt))
            near = []
            for n, L in self._db.locations.items():
                if L.system != sys_ or L.source not in ("db", "user") or L.category in ("om",):
                    continue
                try:
                    d = dist(self._db.global_pos(L, t), pos)
                except Exception:
                    continue
                near.append((d, n))
            near.sort()
            out["nearest"] = [{"name": n, "dist": d} for d, n in near[:3]]
            where = b.name if b else f"space ({sys_})"
            out["label"] = f"Coordinates near {near[0][1]}" if near and near[0][0] < 50_000 else f"Coordinates on {where}" if b else f"Coordinates in {sys_}"
            return out

    def coords_save(self, text, system=None, name=None):
        """Put typed coordinates on the map as one of your waypoints (so the map shows it, and it can go in
        your route): {ok, name, body}."""
        with self._lock:
            c = self._parse_coords(text, system)
            if not c:
                return {"ok": False, "error": "Those don't look like coordinates"}
            name = (name or "").strip() or "Coordinates"
            loc = self._db.capture(name, c["pos"], time.time(), c["system"], "unknown",
                                   f"From coordinates you typed: {str(text).strip()[:120]}", True)
            self._db_changed()
            return {"ok": True, "name": loc.name, "body": loc.body, "system": c["system"]}

    # ---- station positions shared between Quantum users
    def _learned_places(self):
        """Positions for places the map is missing: your own /showlocation readings (places.json) win;
        other Quantum users' agreed readings (from the server, kept in community_places.json) fill
        the rest."""
        merged = dict(gateways.load_learned(COMMUNITY_PLACES_PATH))
        merged.update(gateways.load_learned(PLACES_PATH))
        return merged

    def _share_place(self, name):
        """Send a position you set to the server. Kept in settings until the server has it, and re-sent
        at start-up and with every map sync, so a server that's down or slow doesn't lose it."""
        entry = gateways.load_learned(PLACES_PATH).get(name)
        if not entry:
            return
        unsent = self._settings.setdefault("places_unsent", [])
        if name not in unsent:
            unsent.append(name)
            self._save_settings()

        def done(answered):
            if answered and name in (self._settings.get("places_unsent") or []):
                self._settings["places_unsent"].remove(name)
                self._save_settings()
        self._community.post_place(name, entry, self._dr_cfg().get("username"), on_done=done)

    def _resend_places(self):
        for name in list(self._settings.get("places_unsent") or []):
            if self._community.place_results.get(name, {}).get("state") != "sending":
                self._share_place(name)

    # ------------------------------------------------------------ places named by the wiki
    _ROMAN = {"i": 1, "ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6, "vii": 7, "viii": 8, "ix": 9, "x": 10}

    def _body_keys(self, name):
        """Every way a planet's or moon's name can be written, squashed: "Pyro IV" -> pyroiv and pyro4,
        "ArcCorp (Stanton III)" -> arccorp, stantoniii and stanton3, "Stanton IV - microTech" -> both halves.
        The wiki's resource data names bodies its own way (game codes, Roman numerals), so a moon or planet
        matched nothing and its card couldn't be shown on the map."""
        out = set()
        sq = lambda v: re.sub(r"[^a-z0-9]", "", str(v).lower())
        parts = [name] + re.split(r"\s*[()]\s*|\s+[-–]\s+", str(name))
        for p in parts:
            p = p.strip()
            if not p:
                continue
            out.add(sq(p))
            m = re.fullmatch(r"(.+?)\s+([ivx]+)([a-z]?)", p.lower())      # "pyro iv", "stanton ii b"
            if m and m.group(2) in self._ROMAN:
                out.add(sq(m.group(1)) + str(self._ROMAN[m.group(2)]) + m.group(3))
        out.discard("")
        return out

    def _body_named(self, name, system=None):
        """A planet or moon by any of its names (its map name, its game code "Stanton2b", the wiki's), or None."""
        keys = self._body_keys(name)
        if not keys:
            return None
        sq = lambda v: re.sub(r"[^a-z0-9]", "", str(v or "").lower())
        for b in self._db.bodies.values():
            if b.kind == "star" or (system and b.system != system):
                continue
            mine = {sq(b.name), sq(getattr(b, "internal", ""))} | self._body_keys(b.name)
            mine.discard("")
            if keys & mine:
                return b.name
        return None

    def _body_stop(self, body):
        """The stop for a planet or moon as a whole: its orbital marker, else a place there you can quantum to (Levski
        for Delamar), else None."""
        om = f"OM-1 ({body})"
        if om in self._db.locations:
            return om
        L = [l for l in self._db.locations.values() if l.body == body and l.source == "db" and l.qt and l.pos is not None]
        L.sort(key=lambda l: (classify(l.name, l.category) not in ("city", "station"), l.name))
        return L[0].name if L else None

    def _named_place(self, name, system=None):
        """A wiki place name -> (place you can add to the route or None, planet or moon or None). A planet
        or moon is reached at its orbital marker (OM-1)."""
        if not name:
            return None, None
        k = re.sub(r"[^a-z0-9]", "", str(name).lower())
        idx = getattr(self, "_name_idx", None)
        if idx is None or getattr(self, "_name_idx_n", 0) != len(self._db.locations):
            idx = {}
            for n, L in self._db.locations.items():
                idx.setdefault((re.sub(r"[^a-z0-9]", "", n.lower()), L.system), n)
                idx.setdefault((re.sub(r"[^a-z0-9]", "", n.lower()), None), n)
            self._name_idx, self._name_idx_n = idx, len(self._db.locations)
        exact = next((b.name for b in self._db.bodies.values() if b.kind != "star"
                      and re.sub(r"[^a-z0-9]", "", b.name.lower()) == k and (not system or b.system == system)), None)
        if exact:
            return self._body_stop(exact), exact
        place = idx.get((k, system)) or idx.get((k, None)) or idx.get((k + "station", system))
        if place:
            return place, None
        # then the other ways a planet or moon is written (game code, Roman numerals, "Name (Code)")
        body = self._body_named(name, system) or (self._body_named(name) if system else None)
        if body:
            return self._body_stop(body), body
        # Pyro's Lagrange points: the wiki says "PYR6 L2", the map data "P6-L2"
        m = re.fullmatch(r"pyr(\d)(l\d)", k)
        if m:
            place = idx.get((f"p{m.group(1)}{m.group(2)}", None))
        return place, None

    def _place_rows(self, group):
        """{"names", "more"} from the mission summary -> [{name, place, body}]"""
        out = []
        for n in (group or {}).get("names") or []:
            p, b = self._named_place(n)
            out.append({"name": n, "place": p, "body": b})
        return out

    def mission_page(self, ref=None, code=None, title=None):
        """A mission's own page in Quantum (opened from a blueprint's How you get it): payout, reputation,
        briefing, where it's offered and where it sends you (as places you can add to the route), what it
        needs first and the blueprints it can give."""
        try:
            info = self._missions.page(ref, code, title)
        except Exception:
            return {"ok": False, "error": "The Star Citizen Wiki couldn't be reached. Try again in a minute"}
        if not info:
            return {"ok": True, "found": False}
        info = dict(info)
        info["title"] = self._mission_vars(info.get("title"), info)
        info["description"] = self._mission_vars(info.get("description"), info, below=True)
        for k in ("offered_at", "pickups", "destinations"):
            info[k + "_rows"] = self._place_rows(info.get(k))
        bps = {}
        try:
            for b in (self._gear.items("blueprints").get("items") or []):
                if b.get("out_uuid"):
                    bps[str(b["out_uuid"]).lower()] = b.get("uuid")
                bps.setdefault("name:" + (b.get("name") or "").lower(), b.get("uuid"))
        except Exception:
            pass
        for i in info.get("blueprint_items") or []:
            i["bp"] = bps.get(str(i.get("uuid") or "").lower()) or bps.get("name:" + (i.get("name") or "").lower())
        return {"ok": True, "found": True, "info": info}

    # ------------------------------------------------------------ the Missions tab: employers and factions
    def missions_index(self, fresh=False):
        """Who gives out contracts and what they offer, from Quantum's own game data (contracts_data.json),
        or the Star Citizen Wiki's list while that isn't on this PC: {ok, source, employers: [{name, faction,
        count, types, lawful, unlawful, reward: [min, max], ranks, missions: [...]}]}."""
        rows, source = [], "game"
        c = getattr(self._files, "contracts", None)
        for uid, m in ((c.items if c else {}) or {}).items():
            rep = [r for r in m.get("rep") or [] if r.get("amount")]
            # the faction it's for: one it pays reputation with, else any it names (a 0-rep entry still says whose
            # contract it is; dropping those left some companies with no employer to be listed under)
            fac = (rep[0] if rep else next((r for r in m.get("rep") or [] if r.get("faction")), {})).get("faction")
            ad = self._adagio_claim(m)
            if ad:
                rows.append(ad)
                continue
            rows.append({"title": m.get("title"), "giver": m.get("giver"), "faction": fac,
                         "type": m.get("type"), "reward": m.get("reward"), "reward_max": m.get("reward_max") or m.get("reward"),
                         "currency": m.get("currency"), "lawful": m.get("lawful") is not False, "rank": m.get("rank"),
                         "rep": rep[0].get("amount") if rep else None, "code": m.get("class_name") or m.get("debug_name"),
                         "ref": None, "desc": self._mission_desc(m.get("description"), m) or None,
                         "cargo": [o.get("resource") for o in m.get("cargo") or [] if o.get("resource")][:4],
                         "max_players": m.get("max_players")})
        if not rows:
            source = "wiki"
            try:
                rows = self._missions.wiki_index()
            except Exception:
                return {"ok": False, "error": "Quantum's mission data isn't on this PC yet and the Star Citizen Wiki couldn't be reached. Try again in a minute"}
        emp = {}
        for m in rows:
            title = self._mission_title(m.get("title"), m) if m.get("title") else None
            if not title:
                continue
            name, note = self._mission_giver(m)
            e = emp.setdefault(name.lower(), {"name": name, "factions": {}, "types": {}, "lawful": 0, "unlawful": 0,
                                              "reward": [None, None], "missions": [], "seen": set(), "note": None})
            e["note"] = e["note"] or note
            k = (title.lower(), m.get("type"), m.get("reward_max"))
            if k in e["seen"]:                        # the same contract per system or per tier: once is enough
                continue
            e["seen"].add(k)
            if m.get("faction"):
                e["factions"][m["faction"]] = e["factions"].get(m["faction"], 0) + 1
            if m.get("type"):
                e["types"][m["type"]] = e["types"].get(m["type"], 0) + 1
            e["lawful" if m.get("lawful", True) else "unlawful"] += 1
            for v in (m.get("reward"), m.get("reward_max")):
                if isinstance(v, (int, float)) and v > 0:
                    e["reward"][0] = v if e["reward"][0] is None else min(e["reward"][0], v)
                    e["reward"][1] = v if e["reward"][1] is None else max(e["reward"][1], v)
            e["missions"].append(dict(m, title=title, raw_title=m.get("title")))
        # One page per company: the game files name Covalex's hauling jobs "Covalex Independent Contractors" and its
        # local deliveries "Covalex", both for the Covalex faction. Split in two, the Covalex page had only the 9
        # deliveries (no rank asked) and "You can take now" showed nothing; the ranked hauls were on the other page.
        # A giver named after its own faction is folded into the faction's page (bounty boards stay their own).
        for k in list(emp):
            e = emp.get(k)
            facs = sorted(e["factions"].items(), key=lambda x: -x[1]) if e else []
            fac = facs[0][0] if facs else None
            if not e or not fac or k == fac.lower() or not k.startswith(fac.lower() + " ") or k.endswith("bounties"):
                continue
            tgt = emp.setdefault(fac.lower(), {"name": fac, "factions": {}, "types": {}, "lawful": 0, "unlawful": 0,
                                               "reward": [None, None], "missions": [], "seen": set(), "note": None})
            for m in e["missions"]:
                key = (m["title"].lower(), m.get("type"), m.get("reward_max"))
                if key in tgt["seen"]:
                    continue
                tgt["seen"].add(key)
                tgt["missions"].append(m)
                tgt["lawful" if m.get("lawful", True) else "unlawful"] += 1
            for f, n in e["factions"].items():
                tgt["factions"][f] = tgt["factions"].get(f, 0) + n
            for t, n in e["types"].items():
                tgt["types"][t] = tgt["types"].get(t, 0) + n
            for i, pick in ((0, min), (1, max)):
                vals = [v for v in (tgt["reward"][i], e["reward"][i]) if v is not None]
                tgt["reward"][i] = pick(vals) if vals else None
            tgt["note"] = tgt["note"] or e["note"]
            tgt.setdefault("also", []).append(e["name"])
            del emp[k]
        out = []
        for e in emp.values():
            e.pop("seen")
            facs = sorted(e.pop("factions").items(), key=lambda x: -x[1])
            e["faction"] = facs[0][0] if facs else None
            e["types"] = [t for t, _ in sorted(e["types"].items(), key=lambda x: -x[1])]
            e["count"] = len(e["missions"])
            e["missions"].sort(key=lambda m: ((m.get("rank") if isinstance(m.get("rank"), (int, float)) else 0), m.get("reward_max") or 0, m["title"]))
            out.append(e)
        out.sort(key=lambda e: (-e["count"], e["name"].lower()))
        return {"ok": True, "source": source, "at": getattr(c, "at", None) if source == "game" else None, "employers": out}

    # Salvage rights sold by Adagio Holdings, the salvage rights broker: in the game files these are
    # PU_SalvageContractor_Lawful_<planet>_<size> with their title, giver and briefing all left for the game to fill in
    # (~mission(Contractor|SalvageContractorTitle)), so they were listed under "Local contractors" as "the contractor
    # named in the contract", and Adagio Holdings wasn't an employer at all.
    ADAGIO_PLANETS = {"Stanton1": "Hurston", "Stanton2": "Crusader", "Stanton3": "ArcCorp", "Stanton4": "microTech"}
    ADAGIO_SIZES = {"Intro": "Starter", "VeryEasy": "Very small", "Easy": "Small", "Medium": "Medium", "Hard": "Large",
                    "VeryHard": "Very large"}
    RE_ADAGIO = re.compile(r"^PU_SalvageContractor_Lawful_([A-Za-z]+\d)_([A-Za-z]+)$")

    def _adagio_claim(self, m):
        mm = self.RE_ADAGIO.match(str(m.get("class_name") or ""))
        if not mm or "SalvageContractor" not in str(m.get("giver") or ""):
            return None
        where = self.ADAGIO_PLANETS.get(mm.group(1), mm.group(1))
        size = self.ADAGIO_SIZES.get(mm.group(2), re.sub(r"(?<=[a-z])(?=[A-Z])", " ", mm.group(2)))
        buy = m.get("buy_in")
        desc = (f"Buy the salvage rights to a {size.lower()} wreck near {where} from Adagio Holdings"
                + (f" for {int(buy):,} aUEC" if isinstance(buy, (int, float)) and buy else "")
                + ". The wreck is yours to strip: sell the RMC and construction materials you salvage, or the "
                  "components you pull off it. You pay up front, so there's no payout from the contract itself.")
        return {"title": f"Salvage rights: {size} wreck near {where}", "giver": "Adagio Holdings",
                "faction": "Adagio Holdings", "type": "Salvage", "reward": None, "reward_max": None,
                "currency": m.get("currency"), "lawful": True, "rank": None, "rep": None,
                "code": m.get("class_name"), "ref": None, "desc": desc, "cargo": [], "max_players": m.get("max_players"),
                "buy_in": buy}

    # The game fills some contract givers in only when the contract is offered: "~mission(Contractor|BountyFrom)"
    # is whoever posted the bounty, "~mission(Contractor)" the local contractor. Those are listed under the
    # faction the contract gives reputation with (what the game files do say), else under a plain description.
    RE_GIVER_VAR = re.compile(r"~mission\(([^)]*)\)|\[([A-Za-z][A-Za-z0-9_ |]{1,40})\]")

    def _mission_giver(self, m):
        """A contract's employer for the Missions list -> (name, note or None)."""
        raw = str(m.get("giver") or "").strip()
        fac = str(m.get("faction") or "").strip()
        if raw and not self.RE_GIVER_VAR.search(raw):
            return raw, None
        if not raw:
            return (fac or "Unknown employer"), None
        vars_ = " ".join((a or b or "") for a, b in self.RE_GIVER_VAR.findall(raw)).lower()
        bounty = "bounty" in vars_ or str(m.get("type") or "").lower().startswith("bount")
        rest = self.RE_GIVER_VAR.sub("", raw).strip(" -|:,")         # any words around the gap ("Bounty: ~mission(...)")
        if fac and not self.RE_GIVER_VAR.search(fac):
            name = f"{fac} bounties" if bounty and "bount" not in fac.lower() else fac
            note = ("Bounties posted on behalf of " if bounty else "Contracts given on behalf of ") + fac \
                + ". The game names the contractor when you're offered the contract."
            return name, note
        if rest:
            return rest, "The game names the contractor when you're offered the contract."
        return ("Bounty issuers" if bounty else "Local contractors"), \
            ("Whoever posted the bounty" if bounty else "The contractor") + " is named by the game when you're offered the contract."

    RE_RANK_VAR = re.compile(r"rank|reputation|standing|tier", re.I)

    def _mission_desc(self, text, m=None):
        """A contract's briefing for the Missions tab, readable: the game's text styling (<EM4>…</EM4>) taken out and
        the gaps it fills in per contract (~mission(Location|Address)) said in words (_mission_vars)."""
        t = str(text or "")
        if not t:
            return ""
        t = re.sub(r"</?[A-Za-z][A-Za-z0-9]*>", "", t).replace("\\n", "\n")
        t = self._mission_vars(t, {"systems": (m or {}).get("systems")})
        t = re.sub(r"[ \t]+", " ", t)
        return re.sub(r"\n{3,}", "\n\n", t).strip()[:900]

    def _mission_title(self, text, m=None):
        """A contract's title for the Missions list: the gaps the game fills in are left out or filled with
        what's known ("~mission(ReputationRank) Rank - Direct ~mission(Cargo) Cargo Haul" -> "Member Rank -
        Direct Cargo Haul"), instead of spelled out ("the reputation rank named in the contract Rank…"). The
        briefing keeps the spelled-out version."""
        if not text or not self.RE_MISSION_VAR.search(text):
            return text
        m = m or {}
        rank = m.get("rank") if isinstance(m.get("rank"), str) and m.get("rank").strip() else None

        def sub(mm):
            k = (mm.group(1) or mm.group(2) or "")
            if self.RE_RANK_VAR.search(k):
                return rank or ""
            kk = re.sub(r"[^a-z]", "", k.lower())
            if re.search(r"target|bounty|criminal|person|npc|boss", kk) and not re.search(r"loc|place|ship|from", kk):
                return "a wanted target"
            if re.search(r"ship|vehicle", kk):
                return "a target ship"
            if re.search(r"location|destination|place|site|outpost|planet|moon|system|area|poi|loc", kk):
                filled = self._mission_vars(mm.group(0), m)            # a place only when there's just one
                return "" if "named in the contract" in filled or filled.startswith("one of") else filled
            return ""
        out = self.RE_MISSION_VAR.sub(sub, text)
        out = re.sub(r"\s+", " ", out)
        out = re.sub(r"\s+([,.:;!?])", r"\1", out)
        out = re.sub(r"(^|\s)(-|–|:|\|)\s*(?=\s*(-|–|:|\||$))", " ", out)       # a dash left with nothing beside it
        out = re.sub(r"^\s*(Rank)\s*[-–:]\s*", "", out) if not rank else out     # "Rank - Direct…" with no rank to name
        out = out.strip(" -–:|,")
        out = re.sub(r"\s+(?:to|at|from|in|on|for|the|of|near|with|a|an)$", "", out, flags=re.I)   # "Deliver to" a gap
        out = re.sub(r"\s{2,}", " ", out)
        return out if len(re.sub(r"[^A-Za-z]", "", out)) >= 4 else self._mission_vars(text, m)

    def faction_info(self, name):
        """The wiki's page on a faction: overview, description and reputation ranks."""
        if not name:
            return {"ok": True, "found": False}
        try:
            f = self._missions.faction(name)
        except Exception:
            return {"ok": False, "error": "The Star Citizen Wiki couldn't be reached. Try again in a minute"}
        return {"ok": True, "found": bool(f), "faction": f}

    # ------------------------------------------------------------ piracy sightings (server: piracy.py)
    PIRACY_TTL = 180        # s: how long the server's list is kept before it's asked again

    def piracy_status(self, fresh=False):
        """Where players report pirates, for the place cards' risk notices: {ok, places: {name: {reporters,
        flagged, last}}, confirm, window_days, signed_in, available}. Asked of the Quantum server every few minutes."""
        c = getattr(self, "_piracy", None)
        now = time.time()
        if fresh or not c or now - c["at"] > (self.PIRACY_TTL if c.get("data") else 60):
            data = self._community.piracy() if getattr(self, "_community", None) else None
            c = self._piracy = {"at": now, "data": data or (c or {}).get("data")}
        d = c.get("data") or {}
        return {"ok": True, "available": bool(c.get("data")), "places": d.get("places") or {},
                "confirm": d.get("confirm") or 5, "window_days": d.get("window_days") or 14,
                "cooldown_min": d.get("cooldown_min") or 10, "detailed": bool(d.get("detailed")),
                "spots": d.get("spots") if isinstance(d.get("spots"), dict) else None,     # known spots, set on the admin page
                "signed_in": bool(self._account_token())}

    def piracy_place(self, name, rng="14"):
        """One place's piracy record for its Piracy Reports window. -> {ok, totals, per_day, latest, named, ...} |
        {ok: False, error, old_server}"""
        if not getattr(self, "_community", None) or not self._community.url:
            return {"ok": False, "error": "Quantum isn't connected to the community server."}
        r = self._community.piracy_place(name, "all" if rng == "all" else "14")
        if r is None:
            return {"ok": False, "error": "Couldn't reach the Quantum server."}
        if r.get("status") in ("not_found", "http_404"):
            return {"ok": False, "old_server": True, "error": "The Quantum server doesn't keep piracy records yet."}
        if r.get("status") != "ok":
            return {"ok": False, "error": r.get("message") or "Couldn't load the piracy record."}
        tok = self._account_token()
        mine = []
        if tok:                                   # your own reports there can be withdrawn
            m = self._community.piracy_mine(tok, name)
            mine = m.get("ids") or [] if m.get("status") == "ok" else []
        return dict(r, ok=True, signed_in=bool(tok), mine=mine)

    def piracy_pirates(self, name=None, q=None):
        """Known pirates (named by several players): the list, or one pirate's profile with name.
        -> {ok, pirates} | {ok, pirate, latest} | {ok: False, error}"""
        if not getattr(self, "_community", None) or not self._community.url:
            return {"ok": False, "error": "Quantum isn't connected to the community server."}
        r = self._community.piracy_pirates(name or None, (q or "").strip()[:40] or None)
        if r is None:
            return {"ok": False, "error": "Couldn't reach the Quantum server."}
        if r.get("status") != "ok":
            return {"ok": False, "error": r.get("message") or ("The Quantum server doesn't keep a pirate database yet."
                    if r.get("status") in ("http_404",) else "Couldn't load the pirate database.")}
        return dict(r, ok=True)

    def piracy_rsi(self, name):
        """A known pirate's RSI dossier: {ok, found, handle, name, avatar, url, org, org_hidden} | {ok: False, error, gone}
        (gone: this server doesn't do RSI lookups, or the name isn't in the pirate database: show nothing)."""
        if not name or not getattr(self, "_community", None) or not self._community.url:
            return {"ok": False, "gone": True}
        r = self._community.piracy_rsi(name)
        if r is None:
            return {"ok": False, "error": "Couldn't reach the Quantum server."}
        if r.get("status") in ("not_found", "http_404"):
            return {"ok": False, "gone": True}
        if r.get("status") != "ok":
            return {"ok": False, "error": r.get("message") or "RSI couldn't be reached just now."}
        return dict(r, ok=True)

    def piracy_withdraw(self, rid):
        """Withdraw one of your own piracy reports (sent by mistake). -> {ok} | {ok: False, error}"""
        tok = self._account_token()
        if not tok:
            return {"ok": False, "error": "Sign in to your Quantum account first."}
        r = self._community.piracy_withdraw(tok, rid)
        if r.get("status") == "ok":
            self.piracy_status(fresh=True)
            return {"ok": True}
        return {"ok": False, "error": r.get("message") or {"signed_out": "You were signed out of your Quantum account.",
                                                            "unreachable": "Couldn't reach the Quantum server."}.get(r.get("status"))
                or "Couldn't withdraw that report."}

    def piracy_report(self, name, details=None):
        """Report pirates at one of the map's places, with what happened (details: pirate, seen_at, ship, pirates,
        killed, destroyed, insurance, toll, demands, toll_amount, paid, cargo, cargo_value, notes).
        -> {ok, counted, reporters, flagged, confirm} | {ok: False, error}"""
        L = self._db.locations.get(name)
        if L is None:
            return {"ok": False, "error": "That place isn't on the map."}
        tok = self._account_token()
        if not tok:
            return {"ok": False, "error": "Sign in to your Quantum account to report pirates.", "need": "account"}
        r = self._community.piracy_report(tok, name, L.system, details if isinstance(details, dict) else None)
        st = r.get("status")
        if st == "ok":
            self.piracy_status(fresh=True)
            return {"ok": True, **{k: r.get(k) for k in ("counted", "reporters", "flagged", "confirm", "again_at")}}
        msg = {"signed_out": "You were signed out of your Quantum account.", "unconfirmed": r.get("message"),
               "requests_limit_reached": "That's a lot of reports: try again in a while.",
               "not_found": "The Quantum server doesn't take piracy reports yet.", "http_404": "The Quantum server doesn't take piracy reports yet.",
               "unreachable": "Couldn't reach the Quantum server."}.get(st) or r.get("message") or "The report didn't go through."
        return {"ok": False, "error": msg}

    def commodity_sources(self, name):
        """Where a commodity is mined or harvested (Star Citizen Wiki), each place matched to the map:
        {ok, found, from, sources: [{name, system, type, methods, chance, quality, place, body}]}."""
        try:
            r = self._gear.commodity_sources(name)
        except Exception:
            return {"ok": False, "error": "The Star Citizen Wiki couldn't be reached"}
        if not r or not r.get("sources"):
            return {"ok": True, "found": False}
        rows = []
        for x in r["sources"]:
            # (the wiki's system is "Stanton System"; the map's "Stanton")
            sys0 = re.sub(r"\s+System$", "", str(x.get("system") or "")) or None
            p, b = self._named_place(x["name"], sys0)
            if not p and not b and x.get("display") and x["display"] != x["name"]:
                p, b = self._named_place(x["display"], sys0)        # "Stanton2b" in name, "Daymar" in display
            if not p and not b and x.get("parent"):               # an asteroid field or cave by its planet
                p, b = self._named_place(x["parent"], sys0)
            if p and not b:                                        # a place on a moon: Map can still show the moon
                L0 = self._db.locations.get(p)
                b = getattr(L0, "body", None) if L0 is not None and str(p).startswith("OM-") else None
                # An orbital marker is out in space (no body of its own): its name says whose it is. Without this
                # "Map" flew to the marker, not to the planet or moon the resource is found on
                om = re.match(r"^OM-\d+ \((.+)\)$", str(p))
                if not b and om and om.group(1) in self._db.bodies:
                    b = om.group(1)
            row = dict(x, place=p, body=b)
            # The wiki says "Stanton System"; the map and the panel say "Stanton" (and "near Stanton" says nothing)
            sys_ = re.sub(r"\s+System$", "", str(x.get("system") or "")) or None
            row["system"] = sys_
            if row.get("parent") and re.sub(r"\s+System$", "", str(row["parent"])) == sys_:
                row["parent"] = None
            # "HUR L2" is the asteroid field in the Lagrange point, not the station there (HUR-L2 Faithful Dream
            # Station): say so, so the two aren't mixed up
            L = self._db.locations.get(p) if p else None
            if L is not None and getattr(L, "category", "") == "lpoint":
                row["display"] = f"{p} asteroid field"
                row["type"] = "Lagrange point asteroids"
            rows.append(row)
        return {"ok": True, "found": True, "from": r.get("from"), "sources": rows, "web_url": r.get("web_url")}

    # ------------------------------------------------------------ calibration sharing
    def _cal_file(self):
        try:
            return json.loads(CAL_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {"format": "stanton-nav-calibration", "version": 1, "history": []}

    def _cal_payload(self, data=None):
        """Current alignments plus the evidence behind them."""
        data = data or self._cal_file()
        data.update(format="stanton-nav-calibration", version=1, updated=time.strftime("%Y-%m-%d %H:%M:%S"),
                    bodies={b.name: {"system": b.system, "rotation_offset_deg": round(b.rotation_offset_deg, 6),
                                     "rotation_period_h": b.rotation_period_h, "epoch_utc": b.epoch_utc,
                                     "calibrated_at": b.calibrated_at, "place": b.calibrated_place,
                                     "quality": b.calibration_quality}
                            for b in self._db.bodies.values() if b.calibrated and can_align(b)
                            and b.calibration_quality != "community"})       # datarunners' agreed ones aren't yours
        return data

    def _record_cal(self, kind, body, place, residual):
        """Log each calibration or check. 'residual' is how far off the map was, in degrees; if checks on a
        calibrated planet stay near 0 across sessions and days, the alignment is stable and can be shared."""
        data = self._cal_file()
        data.setdefault("history", []).append({
            "kind": kind, "body": body, "place": place, "residual_deg": round(residual, 4),
            "reading_utc": round(self._player_t or time.time(), 1), "build": self._tracker.build,
            "session": (self._tracker.log_sig or "")[:10]})
        data["history"] = data["history"][-500:]
        try:
            CAL_PATH.write_text(json.dumps(self._cal_payload(data), indent=1), encoding="utf-8")
        except OSError:
            pass
        if (kind.startswith("auto-") or kind == "manual") and self._on_live():   # a new LIVE alignment
            build = self._game_build()       # the checked LIVE build (never a PTU build still held over)
            if build:                        # aligned by you in this game build: datarunners' agreed one doesn't replace it
                self._settings.setdefault("cal_build", {})[body] = str(build)
                self._save_settings()
            self._share_alignment(body, place, kind)

    def _share_alignment(self, body_name, place, kind):
        """Send a new alignment to the Quantum server for this game build. Once another datarunner's
        alignment of the same body in the same build agrees, it earns points toward your rank (the first
        alignments after a game update are the useful ones)."""
        b = self._db.bodies.get(body_name)
        build = self._game_build() if self._on_live() else ""
        if not b or not build:
            return
        # Kept in settings until the server has it (like shared station positions): an alignment made
        # while the server is down, or before you've signed in, is sent with the next map sync instead
        # of being lost. A newer alignment of the same body replaces the waiting one.
        entry = {"body": b.name, "system": b.system, "build": str(build),
                 "offset": round(b.rotation_offset_deg, 6), "period": b.rotation_period_h, "epoch": b.epoch_utc,
                 "place": place, "quality": b.calibration_quality or kind}
        self._settings.setdefault("align_unsent", {})[b.name] = entry
        self._save_settings()
        self._send_alignment(entry)

    def _send_alignment(self, entry):
        user = self._dr_cfg().get("username") or (self._dr_cfg().get("uex_user") or {}).get("username")
        if not user or not self._community.url:
            return                                          # sent once you've signed in

        def done(answered):
            waiting = self._settings.get("align_unsent") or {}
            if answered and waiting.get(entry["body"]) is entry:
                waiting.pop(entry["body"], None)
                self._save_settings()
        self._community.post_alignment(dict(entry, username=user.lower()), on_done=done)

    def _resend_alignments(self):
        """Alignments the server hasn't got yet: only this game build's (an older one is no use to anyone)."""
        build = self._game_build()
        waiting = self._settings.get("align_unsent") or {}
        stale = [k for k, e in waiting.items() if str(e.get("build")) != str(build)] if build else []
        for k in stale:
            waiting.pop(k, None)
        if stale:
            self._save_settings()
        for e in list(waiting.values()):
            if self._community.align_results.get(e["body"], {}).get("state") != "sending":
                self._send_alignment(e)

    def calibration_status(self):
        """Per body: aligned or community values, and what the checks say about drift."""
        with self._lock:
            hist = self._cal_file().get("history", [])
            out = []
            unreleased = self._unreleased_bodies()
            # Lined up for THIS game build? The same test the Data > Jobs alignment list uses (agreed on the server
            # for this build, or lined up by you in it), so Settings and Jobs never disagree. The page reads
            # aligned_now; without it every body ever aligned (an older build, or the shipped map data) showed a
            # tick here while Jobs still listed it as needing alignment.
            build = str(self._game_build() or "")
            srv = getattr(self, "_align_server", None) or {}
            agreed = srv.get("agreed") or {} if str(srv.get("build")) == build else None
            mine_build = {n for n, v in (self._settings.get("cal_build") or {}).items() if str(v) == build}
            mine_build |= {e["body"] for e in hist if str(e.get("build")) == build
                           and (str(e.get("kind", "")).startswith("auto-") or e.get("kind") == "manual")}
            for b in sorted(self._db.bodies.values(), key=lambda b: (b.system, b.kind != "planet", b.name)):
                if not can_align(b) or b.name in unreleased:     # stars, asteroids, unlandable, not on LIVE yet
                    continue
                h = [e for e in hist if e["body"] == b.name]
                checks = [e for e in h if e["kind"] == "check"]
                out.append({"name": b.name, "system": b.system, "kind": b.kind, "calibrated": b.calibrated,
                            "resettable": b.community_offset_deg is not None, "quality": b.calibration_quality,
                            "at": b.calibrated_at, "place": b.calibrated_place, "events": len(h),
                            "checks": len(checks), "sessions": len({e["session"] for e in h if e["session"]}),
                            "worst_check": max((abs(e["residual_deg"]) for e in checks), default=None),
                            "last": h[-1] if h else None,
                            "aligned_now": (None if not build or (agreed is None and b.name not in mine_build)
                                            else b.name in mine_build or b.name in (agreed or {}))})
            return {"bodies": out, "build": self._tracker.build, "version": self._game_version_label(self._tracker.build),
                    "file": str(CAL_PATH)}

    @staticmethod
    def _ver(v):
        """(major, minor) of a game version like "5.0.200.12681" or "4.3.2 LIVE"; None when there's none."""
        m = re.match(r"\s*(\d+)\.(\d+)", str(v or ""))
        return (int(m.group(1)), int(m.group(2))) if m else None

    def _unreleased_bodies(self):
        """{body: "Alpha 5.0"} for planets and moons Quantum built from a test channel (PTU, EPTU...) that the
        LIVE game doesn't have yet: kept off alignment until LIVE reaches that version (playing the PTU
        doesn't count: it only shows once it's in LIVE)."""
        builds = (getattr(self, "_game_bodies", None) or {}).get("builds") or {}
        out = {}
        live = None
        for name, b in builds.items():
            ch, need = str(b.get("channel") or "").upper(), self._ver(b.get("Version") or b.get("Branch", "").replace("sc-alpha-", ""))
            if not ch or ch == "LIVE" or not need or name not in self._db.bodies:
                continue
            # No network and no waiting here (this runs while the map's data is put together): the Game.log's
            # own header, the label kept for the last LIVE build, and UEX's version list as last cached
            try:
                if live is None:
                    last = str(self._settings.get("last_build") or "")
                    labels = self._settings.get("build_labels") or {}
                    lab = labels.get(last) or ""
                    live = (self._ver(lab) if "LIVE" in lab.upper() or not any(c in lab.upper() for c in ("PTU", "EPTU", "TECH", "HOTFIX")) else None) \
                        or (self._logged_version() if self._game_env() == "LIVE" else None) or self._uex_live_version() or ()
            except Exception:
                live = live or ()
            if live and live >= need:
                continue
            out[name] = f"Alpha {need[0]}.{need[1]}"
        return out

    def _logged_version(self):
        """(major, minor) from the Game.log being read (its Branch line), without asking UEX."""
        try:
            with open(self._tracker.log_path or "", "r", encoding="utf-8", errors="replace") as fh:
                head = fh.read(200_000)
        except (OSError, TypeError):
            return None
        m = re.search(r"Branch:\s*sc-alpha-(\d+\.\d+)", head) or re.search(r"(?:File|Product)Version:\s*(\d+\.\d+)\.", head)
        return self._ver(m.group(1)) if m else None

    def _uex_live_version(self):
        try:
            rows, _ = self._uex.get("game_versions", offline=True)
            return self._ver((rows[0] if rows else {}).get("live"))
        except Exception:
            return None

    def reset_calibration(self, name):
        """Go back to the community value for one body."""
        with self._lock:
            b = self._db.bodies.get(name)
            if not b:
                return {"ok": False, "error": "Unknown body"}
            if b.community_offset_deg is None:
                return {"ok": False, "error": "Run python import_data.py once (it keeps your calibrations), then reset"}
            b.rotation_offset_deg, b.calibrated, b.calibrated_at, b.calibrated_place = b.community_offset_deg, False, 0.0, ""
            b.calibration_quality = ""
            self._db.save()
            self._record_cal("reset", name, "", 0.0)
            self._static_version += 1
            return {"ok": True}

    def export_calibrations(self):
        with self._lock:
            if not any(b.calibrated for b in self._db.bodies.values()):
                return {"ok": False, "error": "Nothing calibrated yet"}
            res = webview.windows[0].create_file_dialog(webview.SAVE_DIALOG, save_filename="quantum-calibrations.json")
            if not res:
                return {"ok": False, "error": "cancelled"}
            path = res if isinstance(res, str) else res[0]
            Path(path).write_text(json.dumps(self._cal_payload(), indent=1), encoding="utf-8")
            return {"ok": True, "path": path, "count": sum(1 for b in self._db.bodies.values() if b.calibrated)}

    def import_calibrations(self, path=None):
        """Apply someone's shared calibrations. Newer ones win over yours for the same planet."""
        with self._lock:
            if not path:
                res = webview.windows[0].create_file_dialog(webview.OPEN_DIALOG,
                                                            file_types=("Calibrations (*.json)", "All files (*.*)"))
                if not res:
                    return {"ok": False, "error": "cancelled"}
                path = res[0]
            try:
                data = json.loads(Path(path).read_text(encoding="utf-8"))
                assert data.get("format") == "stanton-nav-calibration"
            except Exception:
                return {"ok": False, "error": "That isn't a Quantum calibration file"}
            applied, skipped = apply_calibrations(self._db, data)
            mine = self._cal_file()     # keep their evidence alongside ours
            seen = {(e["body"], e["reading_utc"]) for e in mine.get("history", [])}
            mine.setdefault("history", []).extend(e for e in data.get("history", []) if (e["body"], e["reading_utc"]) not in seen)
            CAL_PATH.write_text(json.dumps(self._cal_payload(mine), indent=1), encoding="utf-8")
            if applied:
                self._db.save()
                self._static_version += 1
            return {"ok": True, "applied": applied, "skipped": skipped}
