"""Api, part of: The city clock overlay.

A mixin of app.py's Api (class Api(... ClockMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py."""
from qbase import *  # noqa: F401,F403


class ClockMixin:
    # ------------------------------------------------------------ city clock overlay
    def _clock_cfg(self):
        c = {"mode": "off", "position": "top", "h24": True, "size": "large", "again": "seat", "x": 0.5, "y": 0.07,
             **(self._settings.get("city_clock") or {})}
        if c["again"] not in ("seat", "hangar", "both", "none"):
            c["again"] = "seat"
        if c["mode"] not in city_clock.MODES:
            c["mode"] = "10"
        if c["size"] not in city_clock.SIZES:
            c["size"] = "large"
        c["color"] = c.get("color") if c.get("color") in city_clock.COLORS else "blue"
        c["style"] = c.get("style") if c.get("style") in city_clock.STYLES else "full"
        c["opacity"] = c.get("opacity") if c.get("opacity") in city_clock.OPACITIES else 100
        c["where"] = c.get("where") if c.get("where") in city_clock.WHERE else "cities"
        return c

    def _clock_look(self, c):
        return {k: c[k] for k in ("color", "style", "opacity")}

    def _city_local_hours(self, city, t=None):
        """Local time of day (0-24) in a city, from its planet's spin and where its star is."""
        L = self._db.locations.get(city)
        b = self._db.bodies.get(L.body) if L is not None and L.body else None
        star = next((s for s in self._db.bodies.values() if s.kind == "star" and b is not None and s.system == b.system), None)
        if L is None or b is None or star is None or L.kind != "surface" or not b.rotation_period_h:
            return None
        if hasattr(self, "_ground_stop") and not self._ground_stop(L):
            return None                     # above the ground, like Grim HEX in Yela's asteroid belt: no local time
        return nav_core.local_solar_time(b, tuple(L.pos), tuple(star.center), t or time.time())

    def _city_now(self):
        """The city the log says you're in right now (its spaceport counts), or None."""
        if not self._game_on():
            return None
        tr = self._tracker
        cur = tr.cur or {}
        # Only once you're in the game world, and only for where this session's log puts you: not over the
        # launcher, loading screens or main menu because of where you were last time.
        if not tr.in_pu or tr.loading or cur.get("at", 0) < tr.pu_at:
            return None                                   # (the loading screen: you aren't in the world yet)
        spot, spot_at, how = self._log_spot(cur)
        # "All Major Locations": space stations too (Lagrange-point rest stops ARC-L1..L5, CRU-L1..L5, HUR-, MIC-,
        # orbital stations, gateway stations). Arriving by quantum counts: you're there, and you see it.
        if self._clock_cfg().get("where") == "all" and spot and how in ("landed", "log", "jump"):
            st = tr.station_of(spot)
            if st and st in self._db.locations and (how != "log" or spot_at >= tr.pu_at):
                return st
        if not cur.get("landing") and (cur.get("left") or cur.get("jump")):
            return None                                   # took off / in quantum: not in a city any more
        if not spot or how not in ("landed", "log"):
            return None
        city = spaceport_city(spot) or spot
        if city.split(" (")[0].lower() in nav_core.CITIES and city in self._db.locations:
            return city
        # "Other known locations" (Settings): any place on a planet or moon the log puts you at, with a local time
        # (outposts, settlements, distribution centres, Levski…). Only once you've landed or the log names it.
        if self._clock_cfg().get("where") == "all":
            L = self._db.locations.get(city)
            if L is not None and L.kind == "surface" and L.body and L.source != "user" and self._city_local_hours(city) is not None:
                return city
            # Levski: built into Delamar, an asteroid with no day of its own. Shown like a space station (its name,
            # no time), the way the overlay treats stations
            if L is not None and L.body and (self._db.bodies.get(L.body) and self._db.bodies[L.body].kind == "asteroid") and L.source != "user":
                return city
        return None

    def _city_confirmed(self, city, since):
        """A city named only by the log's inventory location ("Location[Stanton1_Lorville]") isn't proof you're
        there: the game names the planet's city for a wide area, so it came up on Hurston's and ArcCorp's moons
        and flying low over the planet. It counts when something else agrees: you're inside an armistice zone
        (cities are one), and your latest /showlocation, if there's a recent one, is near the city."""
        tr = self._tracker
        arm = getattr(tr, "armistice", None)
        if not arm or not arm[0] or arm[1] < since - 600:
            return False                                  # not inside an armistice zone since the log named it
        L = self._db.locations.get(city)
        w = tr.where or {}
        if L is not None and L.body and w.get("body") and w.get("body") != L.body and (w.get("at") or 0) >= since:
            return False                                  # the log puts you on another planet or moon since
        if self._player and self._player_t and time.time() - self._player_t < 900 and self._player_t >= since - 60 \
                and L is not None and self._player_sys == L.system:
            try:
                if dist(self._player, self._db.global_pos(L, self._player_t)) > 60_000:
                    return False                          # your own reading has you somewhere else
            except Exception:
                pass
        return True

    def _city_clock_loop(self):
        while True:
            try:
                with self._lock:
                    cfg = self._clock_cfg()
                    city = self._city_now() if cfg["mode"] != "off" else None
                    now = time.time()
                    if city != self._clock_city:
                        self._clock_city, self._clock_since = city, now     # arrived (or left)
                    # The city is known as soon as you enter its airspace, minutes before you touch down. Getting
                    # out of the pilot's seat there (you've landed) shows the clock again, when you'll see it.
                    veh = self._tracker.vehicle or {}
                    seat_left = veh.get("at") if veh.get("seat") is False else None
                    if seat_left and seat_left != self._clock_seat:
                        self._clock_seat = seat_left
                        if city and now - seat_left < 60 and cfg["again"] in ("seat", "both"):
                            self._clock_since = now
                    # Respawned (after dying, at a city's medical centre, say): you're arriving again
                    spawned = self._tracker.spawned_at
                    if spawned and spawned != getattr(self, "_clock_spawn", None) and (city or now - spawned >= 60):
                        self._clock_spawn = spawned                # (waits a moment for the log to say where you are)
                        if city and now - spawned < 60 and cfg["again"] != "none":
                            self._clock_since = now
                    # Cleared to land: "Hangar Request Completed" (a minute or so before you touch down)
                    hangar = self._tracker.hangar_at
                    if hangar and hangar != getattr(self, "_clock_hangar", None):
                        self._clock_hangar = hangar
                        if city and now - hangar < 60 and cfg["again"] in ("hangar", "both"):
                            self._clock_since = now
                    hours = self._city_local_hours(city, now) if city else None
                    body = self._db.locations[city].body if city else None
                    label, name_only = None, False
                    Lc = self._db.locations[city] if city else None
                    on_rock = bool(Lc is not None and Lc.body and self._db.bodies.get(Lc.body) and self._db.bodies[Lc.body].kind == "asteroid")
                    if city and on_rock:
                        hours, body, name_only = None, f"{Lc.body}, {Lc.system}", True    # Levski: no local time on a rock
                    elif city and hours is None and self._db.locations[city].kind == "space":
                        # A space station or gateway: no planet and no sun overhead, so no local time worth showing.
                        # The overlay shows just its name, and where it is (CRUSADER L1, STANTON) under it.
                        L = self._db.locations[city]
                        lp = re.match(r"^(ARC|CRU|HUR|MIC)-(L[1-5]) ", city)
                        body = (f"{dict(ARC='ArcCorp', CRU='Crusader', HUR='Hurston', MIC='microTech')[lp.group(1)]} {lp.group(2)}"
                                if lp else L.system)
                        name_only = True
                if now < getattr(self, "_clock_preview_until", 0):
                    time.sleep(1)
                    continue                                  # a preview from Settings is showing
                keep = cfg["mode"] == "city" or (cfg["mode"].isdigit() and now - self._clock_since < int(cfg["mode"]))
                if city and (hours is not None or name_only) and keep:
                    self._clock.show({"city": city, "body": body, "hours": hours, "label": label}, cfg["position"], cfg["h24"], cfg["size"],
                                     (cfg["x"], cfg["y"]), self._clock_look(cfg))
                else:
                    self._clock.hide()
            except Exception:
                watcher_mod.log_error("city clock")
            time.sleep(1)

    def set_city_clock(self, mode=None, position=None, h24=None, size=None, again=None, x=None, y=None):
        """Location clock overlay: mode off / 5 / 10 / 15 (seconds after arriving) / city (the whole time there)."""
        with self._lock:
            c = self._clock_cfg()
            if mode in city_clock.MODES:
                c["mode"] = mode
            if position in city_clock.POSITIONS:
                c["position"] = position
            if h24 is not None:
                c["h24"] = bool(h24)
            if size in city_clock.SIZES:
                c["size"] = size
            if again in ("seat", "hangar", "both", "none"):
                c["again"] = again
            for k, v in (("x", x), ("y", y)):
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    c[k] = round(min(1.0, max(0.0, float(v))), 4)
            self._settings["city_clock"] = c
            self._save_settings()
        return {"ok": True, **c}

    def set_city_clock_look(self, prefs):
        """Settings > Location Clock Overlay: colour, layout (full / compact / time only), opacity, and where it
        shows (the four cities, or every known place on a planet or moon)."""
        prefs = prefs or {}
        with self._lock:
            c = self._clock_cfg()
            for k, ok in (("color", city_clock.COLORS), ("style", city_clock.STYLES), ("where", city_clock.WHERE)):
                if prefs.get(k) in ok:
                    c[k] = prefs[k]
            try:
                op = int(prefs.get("opacity")) if prefs.get("opacity") is not None else None
            except (TypeError, ValueError):
                op = None
            if op in city_clock.OPACITIES:
                c["opacity"] = op
            self._settings["city_clock"] = c
            self._save_settings()
        return {"ok": True, **c}

    def city_clock_image(self, city="New Babbage"):
        """The clock as it looks now, as a picture (for placing it in Settings): its size at 1080p."""
        with self._lock:
            c = self._clock_cfg()
            city = city if city in self._db.locations else "New Babbage"
            hours, body = self._city_local_hours(city), self._db.locations[city].body
        try:
            import base64, io
            img = city_clock.render({"city": city, "body": body, "hours": hours or 12.0}, RES / "ui" / "fonts",
                                    city_clock.SIZES.get(c["size"], 1.0), c["h24"], c["color"], c["style"])
            raw = bytearray(img.tobytes())          # the overlay's colours are premultiplied: undo that for a picture
            for i in range(0, len(raw), 4):
                a = raw[i + 3]
                if 0 < a < 255:
                    raw[i] = min(255, raw[i] * 255 // a)
                    raw[i + 1] = min(255, raw[i + 1] * 255 // a)
                    raw[i + 2] = min(255, raw[i + 2] * 255 // a)
            from PIL import Image
            img = Image.frombytes("RGBA", img.size, bytes(raw))
            buf = io.BytesIO()
            img.save(buf, "PNG")
            return {"ok": True, "image": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(),
                    "w": img.size[0], "h": img.size[1]}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def preview_city_clock(self, city="New Babbage"):
        """Show the clock for a few seconds (once you click back into Star Citizen) to see how it looks."""
        with self._lock:
            c = self._clock_cfg()
            city = city if city in self._db.locations else "New Babbage"
            hours, body = self._city_local_hours(city), self._db.locations[city].body
        if hours is None:
            return {"ok": False, "error": "That city's planet has no day length in the map data"}
        self._clock_preview_until = time.time() + 15
        self._clock.show({"city": city, "body": body, "hours": hours}, c["position"], c["h24"], c["size"], (c["x"], c["y"]),
                         self._clock_look(c))
        return {"ok": True, "available": city_clock.AVAILABLE}

    # ------------------------------------------------------------ death notice overlay ("You were killed by")
    # Settings > Death Notice Overlay: on for 5 / 10 / 15 / 30 seconds after you die (or off), where it sits, its size,
    # colour, layout and opacity, the same way as the location clock. Who killed you comes from Game.log
    # (gamelog.death_cause); telemetry's death event shows it the moment it happens, filled in when the log line comes.
    KILL_SAME_S = 20               # two deaths this close together (telemetry's, then the log's): one notice

    def _kill_cfg(self):
        c = {"mode": "off", "position": "upper", "size": "medium", "x": 0.5, "y": 0.2, "color": "red", "style": "full",
             "opacity": 100, "detail": "name", "item": "name", **(self._settings.get("kill_notice") or {})}
        if c["mode"] not in kill_notice.MODES:
            c["mode"] = "off"
        if c["position"] not in kill_notice.POSITIONS:
            c["position"] = "upper"
        if c["size"] not in kill_notice.SIZES:
            c["size"] = "medium"
        c["color"] = c["color"] if c.get("color") in kill_notice.COLORS else "red"
        c["style"] = c["style"] if c.get("style") in kill_notice.STYLES else "full"
        c["opacity"] = c["opacity"] if c.get("opacity") in kill_notice.OPACITIES else 100
        c["detail"] = c["detail"] if c.get("detail") in kill_notice.DETAILS else "name"     # (weapons aren't shown for now)
        c["item"] = c["item"] if c.get("item") in kill_notice.ITEMS else "name"
        return c

    def _kill_view(self):
        """For get_live: the settings, and the last death the notice was shown for."""
        return {**self._kill_cfg(), "available": kill_notice.AVAILABLE, "last": getattr(self, "_kill_last", None)}

    def _kill_info(self, death_at):
        """What the notice says for the death at death_at: the log's cause when it has one for that moment."""
        cur = self._tracker.cur or {}
        cause = cur.get("cause") if cur.get("dead") and abs((cur.get("at") or 0) - death_at) < 30 else None
        return kill_notice.death_text(cause)

    def _kill_notice_loop(self):
        st = {"seen": None, "since": 0.0, "at": None}
        while True:
            try:
                self._kill_notice_tick(st, time.time())
            except Exception:
                watcher_mod.log_error("death notice")
            time.sleep(0.4)

    def _kill_notice_tick(self, st, now):
        cfg = self._kill_cfg()
        notice = getattr(self, "_kill_notice", None)
        if notice is None:
            return
        if now < getattr(self, "_kill_preview_until", 0):
            return                                          # a preview from Settings is showing
        tr = getattr(self, "_tracker", None)
        cur = (tr.cur or {}) if tr else {}
        log_at = cur.get("at") if cur.get("dead") else None
        death_at = max([a for a in (log_at, getattr(self, "_tel_dead_at", None)) if a], default=None)
        if st["seen"] is None:
            st["seen"] = death_at or 0.0                    # a death from before Quantum started isn't new
        elif death_at and death_at - st["seen"] > self.KILL_SAME_S and now - death_at < 20 and self._game_on():
            st["seen"], st["since"], st["at"] = death_at, now, death_at
        elif death_at and death_at > st["seen"]:
            st["seen"] = death_at                           # the log's line for the same death: same notice, now with who
            if st["at"]:
                st["at"] = death_at
        up = cfg["mode"] != "off" and st["at"] and now - st["since"] < int(cfg["mode"] if cfg["mode"].isdigit() else 0)
        if up:
            info = self._kill_info(st["at"])
            self._kill_last = {**info, "at": st["at"]}
            notice.show(info, cfg["position"], True, cfg["size"], (cfg["x"], cfg["y"]),
                        {k: cfg[k] for k in ("color", "style", "opacity", "detail", "item")})
        else:
            notice.hide()

    def set_kill_notice(self, mode=None, position=None, size=None, x=None, y=None):
        """Death notice overlay: mode off / 5 / 10 / 15 / 30 (seconds after you die), where and how big."""
        with self._lock:
            c = self._kill_cfg()
            if mode in kill_notice.MODES:
                c["mode"] = mode
            if position in kill_notice.POSITIONS:
                c["position"] = position
            if size in kill_notice.SIZES:
                c["size"] = size
            for k, v in (("x", x), ("y", y)):
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    c[k] = round(min(1.0, max(0.0, float(v))), 4)
            self._settings["kill_notice"] = c
            self._save_settings()
        return {"ok": True, **c}

    def set_kill_notice_look(self, prefs):
        """Death notice overlay: colour, design (kill_notice.STYLES), opacity, what it says (detail) and whether the
        kill feed / banner shows the weapon or ship by name or as an icon (item)."""
        prefs = prefs or {}
        with self._lock:
            c = self._kill_cfg()
            for k, ok in (("color", kill_notice.COLORS), ("style", kill_notice.STYLES), ("detail", kill_notice.DETAILS),
                          ("item", kill_notice.ITEMS)):
                if prefs.get(k) in ok:
                    c[k] = prefs[k]
            try:
                op = int(prefs.get("opacity")) if prefs.get("opacity") is not None else None
            except (TypeError, ValueError):
                op = None
            if op in kill_notice.OPACITIES:
                c["opacity"] = op
            self._settings["kill_notice"] = c
            self._save_settings()
        return {"ok": True, **c}

    KILL_SAMPLE = {"title": "You were killed by", "name": "SentimentalCoconut", "sub": "P4-AR Rifle  //  Ballistic",
                   "killer": "SentimentalCoconut", "weapon": "P4-AR Rifle", "kind": "weapon", "item": "P4-AR Rifle",
                   "extra": "Ballistic"}
    KILL_SAMPLE_SHIP = {"title": "You were killed by", "name": "SentimentalCoconut", "sub": "Cutlass Black  //  Combat",
                        "killer": "SentimentalCoconut", "weapon": "Cutlass Black", "kind": "ship", "item": "Cutlass Black",
                        "extra": "Combat"}

    def _kill_sample(self, c):
        """The example the previews show: a kill on foot, or a ship kill when the details chosen are about ships."""
        return self.KILL_SAMPLE_SHIP if c.get("detail") == "ship" else self.KILL_SAMPLE

    def kill_notice_image(self, style=None):
        """The notice as it looks now, as a picture (for placing it in Settings): its size at 1080p. style: one design's
        picture with the current colour and details (the design choices in Settings), else the chosen design."""
        c = self._kill_cfg()
        style = style if style in kill_notice.STYLES else c["style"]
        try:
            import base64, io
            from PIL import Image
            img = kill_notice.render(self._kill_sample(c), RES / "ui" / "fonts", kill_notice.SIZES.get(c["size"], 1.0), c["color"], style,
                                     c["detail"], c["item"])
            raw = bytearray(img.tobytes())          # premultiplied: undone for a picture
            for i in range(0, len(raw), 4):
                a = raw[i + 3]
                if 0 < a < 255:
                    raw[i] = min(255, raw[i] * 255 // a)
                    raw[i + 1] = min(255, raw[i + 1] * 255 // a)
                    raw[i + 2] = min(255, raw[i + 2] * 255 // a)
            img = Image.frombytes("RGBA", img.size, bytes(raw))
            buf = io.BytesIO()
            img.save(buf, "PNG")
            return {"ok": True, "image": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(),
                    "w": img.size[0], "h": img.size[1]}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def preview_kill_notice(self):
        """Show the notice for a few seconds (once you click back into Star Citizen) to see how it looks."""
        c = self._kill_cfg()
        notice = getattr(self, "_kill_notice", None)
        if notice is None:
            return {"ok": False, "error": "The overlay isn't running"}
        self._kill_preview_until = time.time() + 10
        notice.show(self._kill_sample(c), c["position"], True, c["size"], (c["x"], c["y"]),
                    {k: c[k] for k in ("color", "style", "opacity", "detail", "item")})

        def later():
            time.sleep(10.2)
            if time.time() >= getattr(self, "_kill_preview_until", 0):
                notice.hide()
        threading.Thread(target=later, daemon=True).start()
        return {"ok": True, "available": kill_notice.AVAILABLE}

    def set_option(self, key, value):
        """Simple on/off settings shown in the Settings panel."""
        if key not in ("clear_log_on_start",):
            return {"ok": False}
        self._settings[key] = bool(value)
        self._save_settings()
        return {"ok": True}

    # The left-hand bar as the user arranged it: its buttons top to bottom ("|" is the space between the upper and the
    # lower ones), and the ones they took off it (off). Both empty: the default.
    def rail_order(self):
        o, off = self._settings.get("rail_order"), self._settings.get("rail_off")
        return {"ok": True, "order": o if isinstance(o, list) else [], "off": off if isinstance(off, list) else []}

    def rail_order_set(self, order, off=None):
        order = [g[:30] for g in order if isinstance(g, str)][:40] if isinstance(order, list) else []
        off = [g[:30] for g in off if isinstance(g, str)][:40] if isinstance(off, list) else []
        if off:
            self._settings["rail_off"] = off
        else:
            self._settings.pop("rail_off", None)
        if order:
            self._settings["rail_order"] = order
        else:
            self._settings.pop("rail_order", None)
        self._save_settings()
        return {"ok": True, "order": order, "off": off}

    # Quantum's own title bar (Settings > Window). "quantum": the page draws the bar, "windows": the normal
    # Windows frame. Chosen when the window opens, so a change takes effect at the next start.
    def window_style(self):
        from desktop import frameless
        style = "windows" if self._settings.get("window_style") == "windows" or not frameless.AVAILABLE else "quantum"
        return {"ok": True, "style": style, "active": bool(getattr(self, "_frameless", False)),
                "max": frameless.is_maximised(), "available": frameless.AVAILABLE}

    def set_window_style(self, style):
        self._settings["window_style"] = "windows" if style == "windows" else "quantum"
        self._save_settings()
        return self.window_style()

    def win_minimize(self):
        from desktop import frameless
        return frameless.minimise()

    def win_toggle_max(self):
        from desktop import frameless
        return {"max": frameless.toggle_maximise()}

    def win_close(self):
        from desktop import frameless
        return frameless.close()

    def win_drag(self, edge="caption"):
        from desktop import frameless
        return frameless.drag(edge)

    def test_autoloc(self, delay=5):
        self._sender.send_after(delay)
        return {"ok": True}

    def hospital_info(self, name):
        """The Hospital / Clinic tile's window: the place's hospital or clinic (name, description, picture, wiki
        page, from the Star Citizen Wiki data) and what your Game.log said while you were there (checking in, a
        room or bed, an imprint set): {ok, place, facilities: [...], visits: [{text, at, place, room}]}.
        What its pharmacy sells comes from uex_place_shop (the Medical group)."""
        r = self._services.get(name) or {}
        facilities = list(r.get("medical") or [])
        places = set(place_group(name)) | {f["name"] for f in facilities}
        t = getattr(self, "_tracker", None)
        try:
            visits = t.medical_at(places) if t else []
        except Exception:
            visits = []
        return {"ok": True, "place": name, "facilities": facilities, "visits": visits[:12]}

    def get_services(self, name):
        """Services, jurisdiction and in-game description for one place (None if unknown), plus fuel
        prices from UEX when there's a token."""
        r = self._services.get(name)
        out = dict(r, pad=services.pad_from(r["amenities"])) if r else None
        # Fuel prices come from UEX. The card used to wait for them, so when UEX was slow (each request can take up to
        # 40 s) the services sat on "Loading" for a minute in every version. Now the last prices downloaded are used at
        # once, and new ones are fetched in the background; "fuel_pending" asks the card to look again shortly.
        fuel = self._fuel_at(name, offline=True)
        pending = self._fuel_refresh()
        if fuel:
            out = dict(out or {"amenities": [], "pad": None}, fuel=fuel)
        if pending and out is not None and not fuel:
            out = dict(out, fuel_pending=True)
        return out

    def _fuel_refresh(self):
        """Fetch UEX's fuel prices and terminals in the background when the saved ones are out of date (one fetch at a
        time). -> True while one is running."""
        if not self._uex.token:
            return False
        t = getattr(self, "_fuel_thread", None)
        if t is not None and t.is_alive():
            return True
        last = getattr(self, "_fuel_tried", 0)
        if time.time() - last < 60:
            return False

        def run():
            try:
                self._uex.place_map(self._db.locations)
                self._uex.get("fuel_prices_all")
            except Exception:
                pass
        self._fuel_tried = time.time()
        t = self._fuel_thread = threading.Thread(target=run, daemon=True)
        t.start()
        return True
