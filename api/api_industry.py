"""Api, part of: Industry (the rail's Industry section): mining, salvage, refining and crafting tools, tied into
My Fleet, Inventory, Goals, the Refinery orders, the Cart and your orgs.

A mixin of app.py's Api (class Api(... IndustryMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py.

  Will it crack?      a rock's mass and resistance (and instability) against a My Fleet ship's own lasers, modules
                      and a mining gadget: whether it breaks, at what laser power, and how many of a MOLE's lasers it
                      takes. The fracture model is the community's (Mort13's measurements, used by every rock-breaker
                      calculator): a rock breaks when the lasers' power, less what the rock resists, adds up to a
                      fifth of its mass. Resistance modifiers multiply (a -25% head and a -15% module: x0.75 x0.85).
  Rock log            rocks you scanned (and whether they cracked), on this PC, and sent to the Quantum server when it
                      keeps them (server: industry.py), which builds the signature table below from everyone's.
  Signatures          what a radar signature is: a rock type's base signature times how many rocks are there. The
                      bases come from mining_signatures.json (Quantum's game-file tools) when it's there, the server's
                      table, and your own logged rocks.
  Refine or sell      the refineries' yield bonus for an ore (UEX refineries_yields) and the sell prices of the ore and
                      the refined commodity: what a terminal's quote has to beat for refining to pay.
  Salvage             what RMC and Construction Materials sell for, and where.
  Wreck sightings     wrecks players have seen and where (server: industry.py), each kept for a few hours.
  Crafting            what a blueprint's ingredients come to against your inventory (Can I craft it?), what crafting
                      costs next to buying it, and your craft queue (personal kind "craftq", kept with your Quantum
                      account like the other personal lists).
  Industry earnings   ore and salvage sales from the earnings log (game/session_stats.py), today, this week and per
                      session, for the Overview and an org op's payout."""
from qbase import *  # noqa: F401,F403
from api.api_personal import _key, _ore_key, _in_unit, _num, _ms  # noqa: E402

IND_ROCKS_MAX = 400
MINING_SHIP_RX = re.compile(r"prospector|\bmole\b|\broc\b|golem|arrastra|orion|atls\s*geo", re.I)
SALVAGE_SHIP_RX = re.compile(r"vulture|reclaimer|fortune|salvation|\bmoth\b|vulcan", re.I)
# Salvage's two commodities (UEX's names), by what the game calls them
SALVAGE_GOODS = (("RMC", "Recycled Material Composite"), ("CMAT", "Construction Materials"))
SIG_FILE = "mining_signatures.json"
# A rock breaks when the lasers' power, less what the rock resists, adds up to its mass / 5 (see the docstring)
CRACK_DIVISOR = 5.0


def _pct_of(st, *keys):
    """The first of keys a part's stats have, as a percent modifier (-25 means 25% less), or 0."""
    for k in keys:
        v = (st or {}).get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return float(v)
    return 0.0


def _fact_pct(facts, *words):
    """A gadget's percent from the wiki's description rows ([["Resistance", "-50%"], ...]), or None."""
    for row in facts or []:
        if not isinstance(row, (list, tuple)) or len(row) < 2:
            continue
        name = str(row[0] or "").lower()
        if any(w in name for w in words):
            m = re.search(r"([+-−]?\s*\d+(?:\.\d+)?)\s*%", str(row[1]))
            if m:
                return float(m.group(1).replace("−", "-").replace(" ", ""))
    return None


class IndustryMixin:
    # ---------------------------------------------------------------- ships for the tools
    def ind_ships(self):
        """My Fleet's ships, mining and salvage ones first: {ok, ships: [{uid, name, full, kind, photo, scu, main}]}."""
        try:
            r = self.fleet_list()
        except Exception as e:
            return {"ok": False, "error": str(e)}
        out = []
        for f in r.get("ships") or []:
            n = f"{f.get('full') or ''} {f.get('name') or ''}"
            kind = "mining" if MINING_SHIP_RX.search(n) else "salvage" if SALVAGE_SHIP_RX.search(n) else "other"
            out.append({"uid": f.get("uid"), "name": f.get("name"), "full": f.get("full") or f.get("name"), "kind": kind,
                        "photo": f.get("photo"), "scu": f.get("scu"), "main": f.get("uid") == r.get("main"),
                        "loadout": f.get("primary_name")})
        order = {"mining": 0, "salvage": 1, "other": 2}
        out.sort(key=lambda s: (order[s["kind"]], not s["main"], (s["full"] or "").lower()))
        return {"ok": True, "ships": out}

    # ---------------------------------------------------------------- mining gadgets (BoreMax, Sabir, OptiMax…)
    def ind_gadgets(self):
        """The mining gadgets with the modifiers they put on a rock: {ok, gadgets: [{name, uuid, resistance,
        instability, window, note}]}. From the Star Citizen Wiki's item records (cached a day here)."""
        c = getattr(self, "_ind_gadgets", None)
        if c and time.time() - c[0] < 86400 and c[1]:
            return {"ok": True, "gadgets": c[1]}
        try:
            r = self.gear_list("gadgets")
        except Exception as e:
            return {"ok": False, "error": str(e), "gadgets": []}
        items = [i for i in (r.get("items") or []) if i.get("kind") == "Mining gadget" and not i.get("variant_of")]
        recs = self._lookup_all(lambda i: self._wikiapi.item(i.get("uuid"), i.get("name")), items) if items else []
        out = []
        for i, rec in zip(items, recs):
            st = fleet.work_stats(rec) if rec else {}
            facts = i.get("facts") or []
            res = st.get("wp_resistance")
            if res is None:
                res = _fact_pct(facts, "resist")
            inst = st.get("wp_laser_instability", st.get("wp_instability"))
            if inst is None:
                inst = _fact_pct(facts, "instab")
            win = st.get("wp_optimal_charge_window_size")
            if win is None:
                win = _fact_pct(facts, "window")
            out.append({"name": i.get("name"), "uuid": i.get("uuid"), "resistance": res, "instability": inst, "window": win,
                        "buy": (i.get("buy") or [])[:1]})
        out.sort(key=lambda g: (g["resistance"] is None, g["resistance"] if g["resistance"] is not None else 0, g["name"] or ""))
        self._ind_gadgets = (time.time(), out)
        return {"ok": True, "gadgets": out}

    # ---------------------------------------------------------------- Will it crack?
    @staticmethod
    def _ind_lasers(lo, actives=True):
        """A loadout's mining lasers with their modules: [{port, name, power, power_mult, res_mult, inst_mult, modules}]."""
        slots = lo.get("slots") or []

        def st_of(sl):
            return (sl.get("fitted_stats") if sl.get("fitted") else (sl.get("stock") or {}).get("stats")) or {}

        def name_of(sl):
            return sl.get("fitted") or (sl.get("stock") or {}).get("name") or sl.get("label") or sl.get("port")
        out = []
        for sl in slots:
            if sl.get("type") != "WeaponMining" or not (sl.get("fitted") or sl.get("stock")):
                continue
            st = st_of(sl)
            power = st.get("w_laser_power_max") or st.get("w_mining_laser_power_max") or st.get("w_power_max")
            if not power:
                continue
            res_mult = 1 + _pct_of(st, "wp_resistance") / 100.0
            inst_mult = 1 + _pct_of(st, "wp_laser_instability", "wp_instability") / 100.0
            pw_mult, mods, skipped = 1.0, [], []
            for m in slots:
                if m.get("type") != "MiningModifier" or not str(m.get("port") or "").startswith(str(sl.get("port")) + "/"):
                    continue
                if not (m.get("fitted") or m.get("stock")):
                    continue
                ms = st_of(m)
                active = FleetMixin_active(ms)
                if active and not actives:
                    skipped.append(name_of(m))
                    continue
                pw_mult *= 1 + _pct_of(ms, "wp_laser_power", "wp_mining_laser_power") / 100.0
                res_mult *= 1 + _pct_of(ms, "wp_resistance") / 100.0
                inst_mult *= 1 + _pct_of(ms, "wp_laser_instability", "wp_instability") / 100.0
                mods.append({"name": name_of(m), "active": active})
            out.append({"port": sl.get("port"), "label": sl.get("label") or sl.get("where") or "Mining laser", "name": name_of(sl),
                        "power": float(power), "power_mult": round(pw_mult, 4), "res_mult": round(res_mult, 4),
                        "inst_mult": round(inst_mult, 4), "modules": mods, "skipped": skipped})
        return out

    @staticmethod
    def _ind_break(lasers, mass, res, gadget_res=0.0):
        """The fracture sum for some lasers: (effective power, [per laser {eff_res, effective}])."""
        g = 1 + (gadget_res or 0) / 100.0
        tot, per = 0.0, []
        for L in lasers:
            r_eff = max(0.0, min(0.99, res / 100.0 * L["res_mult"] * g))
            eff = L["power"] * L["power_mult"] * (1 - r_eff)
            per.append({"eff_res": round(r_eff * 100, 1), "effective": round(eff, 1)})
            tot += eff
        return tot, per

    def ind_crack(self, uid, mass, resistance, instability=None, gadget=None, actives=True):
        """Will this rock crack with this My Fleet ship? mass (kg), resistance and instability as the scanner shows
        them. gadget: a mining gadget's name to put on the rock (None: tried with each, to suggest one).
        -> {ok, verdict: easy | ok | gadget | crew | no, need, have, ratio, throttle, lasers: [...], lasers_needed,
        gadgets: [{name, ratio, works}], instability, ship}"""
        try:
            mass, res = float(mass), float(resistance)
        except (TypeError, ValueError):
            return {"ok": False, "error": "Type the rock's mass and resistance as the scanner shows them"}
        if mass <= 0 or not 0 <= res < 100:
            return {"ok": False, "error": "Mass is in kg (above 0) and resistance in percent (0 to 99)"}
        lo = self.fleet_loadout(uid)
        if not lo.get("ok"):
            return lo
        lasers = self._ind_lasers(lo, bool(actives))
        if not lasers:
            return {"ok": False, "error": f"{lo['ship'].get('full') or 'This ship'} has no mining laser fitted"}
        gl = (self.ind_gadgets().get("gadgets") or [])
        gsel = next((x for x in gl if gadget and (x["name"] or "").lower() == str(gadget).lower()), None)
        g_res = (gsel or {}).get("resistance") or 0.0
        need = mass / CRACK_DIVISOR
        have, per = self._ind_break(lasers, mass, res, g_res)
        for L, p in zip(lasers, per):
            L.update(p)
            L["power_now"] = round(L["power"] * L["power_mult"], 1)
        ratio = have / need if need else 99
        # a MOLE's lasers each need someone on them: how many (strongest first) it takes
        order = sorted(range(len(lasers)), key=lambda i: -lasers[i]["effective"])
        run, needed = 0.0, None
        for k, i in enumerate(order, 1):
            run += lasers[i]["effective"]
            if run >= need:
                needed = k
                break
        # every gadget tried on the rock, to say which (if any) would make it break
        tries = []
        for x in gl:
            if x.get("resistance") is None:
                continue
            h, _ = self._ind_break(lasers, mass, res, x["resistance"])
            tries.append({"name": x["name"], "resistance": x["resistance"], "instability": x.get("instability"),
                          "ratio": round(h / need, 3), "works": h >= need})
        tries.sort(key=lambda t: -t["ratio"])
        inst = None
        if instability not in (None, ""):
            try:
                gi = 1 + ((gsel or {}).get("instability") or 0) / 100.0
                inst = round(float(instability) * max(L["inst_mult"] for L in lasers) * gi, 1)
            except (TypeError, ValueError):
                inst = None
        if ratio >= 1.15:
            verdict = "easy"
        elif ratio >= 1.0:
            verdict = "ok"
        elif not gsel and any(t["works"] for t in tries):
            verdict = "gadget"
        else:
            verdict = "no"
        if verdict in ("easy", "ok") and len(lasers) > 1 and needed and needed > 1:
            verdict = "crew"
        return {"ok": True, "verdict": verdict, "need": round(need, 1), "have": round(have, 1), "ratio": round(ratio, 3),
                "throttle": round(min(100.0, need / have * 100), 1) if have else None,
                "lasers": lasers, "lasers_needed": needed, "gadget": gsel, "gadgets": tries[:6], "instability": inst,
                "ship": {"uid": uid, "name": lo["ship"].get("full") or lo["ship"].get("name"), "photo": lo["ship"].get("photo")},
                "actives": bool(actives)}

    def ind_crack_curve(self, uid, gadget=None, actives=True):
        """The heaviest rock the ship breaks at each resistance (0-90%): {ok, points: [[res, kg]]}, for the chart."""
        lo = self.fleet_loadout(uid)
        if not lo.get("ok"):
            return lo
        lasers = self._ind_lasers(lo, bool(actives))
        if not lasers:
            return {"ok": False, "error": "No mining laser fitted"}
        gl = self.ind_gadgets().get("gadgets") or []
        gsel = next((x for x in gl if gadget and (x["name"] or "").lower() == str(gadget).lower()), None)
        pts = []
        for r in range(0, 91, 5):
            h, _ = self._ind_break(lasers, 1, r, (gsel or {}).get("resistance") or 0)
            pts.append([r, round(h * CRACK_DIVISOR)])
        return {"ok": True, "points": pts}

    # ---------------------------------------------------------------- rocks you logged, and signatures
    def _ind(self):
        return self._settings.setdefault("industry", {})

    def ind_rocks(self):
        """Your logged rocks, newest first: {ok, rocks}."""
        return {"ok": True, "rocks": list(self._ind().get("rocks") or [])}

    def ind_rock_log(self, rock):
        """Log a rock: {type, mass, resistance, instability, signature, count, cracked, ship, gadget, place, ore: [{name, pct}]}.
        Kept here (the last 400) and sent to the Quantum server when it keeps them (its signature table)."""
        if not isinstance(rock, dict):
            return {"ok": False, "error": "Nothing to log"}
        n = lambda k, lo=0, hi=10 ** 9: _num(rock.get(k), lo, hi)
        e = {k: v for k, v in {
            "id": "r" + secrets.token_hex(5), "at": int(time.time()), "type": str(rock.get("type") or "")[:60] or None,
            "mass": n("mass"), "resistance": n("resistance", 0, 100), "instability": n("instability", 0, 10000),
            "signature": n("signature"), "count": int(rock["count"]) if str(rock.get("count") or "").isdigit() else None,
            "cracked": rock.get("cracked") if isinstance(rock.get("cracked"), bool) else None,
            "ship": str(rock.get("ship") or "")[:60] or None, "gadget": str(rock.get("gadget") or "")[:60] or None,
            "place": str(rock.get("place") or "")[:80] or None,
            "ore": [{"name": str(o.get("name"))[:40], "pct": _num(o.get("pct"), 0, 100)} for o in (rock.get("ore") or [])[:8]
                    if isinstance(o, dict) and o.get("name")] or None}.items() if v is not None}
        if not any(k in e for k in ("mass", "signature")):
            return {"ok": False, "error": "Add at least the rock's mass or its signature"}
        L = self._ind().setdefault("rocks", [])
        L.insert(0, e)
        del L[IND_ROCKS_MAX:]
        self._save_settings()
        sent = None
        tok, com = self._account_token(), getattr(self, "_community", None)
        if tok and com:
            try:
                r = com.industry(tok, "rock/report", e)
                sent = r.get("status") == "ok"
            except Exception:
                sent = False
        return {"ok": True, "rock": e, "sent": sent}

    def ind_rock_delete(self, rid):
        L = self._ind().setdefault("rocks", [])
        L[:] = [x for x in L if x.get("id") != rid]
        self._save_settings()
        return {"ok": True}

    def _sig_file(self):
        for base in (HERE, RES):
            try:
                d = json.loads((base / SIG_FILE).read_text(encoding="utf-8"))
                return d.get("bases") or {}
            except Exception:
                continue
        return {}

    def ind_signatures(self):
        """Known base signatures by rock type: {ok, bases: [{type, base, source, n}]}. From the game files
        (mining_signatures.json), the Quantum server (everyone's logged rocks) and your own logs, in that order."""
        bases = {}
        for k, v in self._sig_file().items():
            if isinstance(v, (int, float)) and v > 0:
                bases[k] = {"type": k, "base": float(v), "source": "game files", "n": None}
        c = getattr(self, "_ind_sig_srv", None)
        if not c or time.time() - c[0] > 3600:
            srv = None
            com = getattr(self, "_community", None)
            if com:
                try:
                    r = com.industry(None, "signatures")
                    srv = r.get("bases") if r.get("status") == "ok" else None
                except Exception:
                    srv = None
            c = self._ind_sig_srv = (time.time(), srv or [])
        for b in c[1] or []:
            if isinstance(b, dict) and b.get("type") and b.get("base") and b["type"] not in bases:
                bases[b["type"]] = {"type": b["type"], "base": float(b["base"]), "source": "Quantum players", "n": b.get("n")}
        mine = {}
        for r in self._ind().get("rocks") or []:
            if r.get("type") and r.get("signature") and r.get("count"):
                mine.setdefault(r["type"], []).append(r["signature"] / r["count"])
        for t, L in mine.items():
            if t not in bases:
                L.sort()
                bases[t] = {"type": t, "base": round(L[len(L) // 2], 1), "source": "your rocks", "n": len(L)}
        return {"ok": True, "bases": sorted(bases.values(), key=lambda b: b["base"])}

    def ind_signature_lookup(self, value):
        """What a radar signature may be: each known base it's (close to) a whole multiple of, fewest rocks first.
        {ok, value, matches: [{type, base, count, off_pct, source}]}"""
        try:
            v = float(str(value).replace(",", ""))
        except (TypeError, ValueError):
            return {"ok": False, "error": "Type the signature number the scanner shows"}
        out = []
        for b in self.ind_signatures()["bases"]:
            n = round(v / b["base"])
            if 1 <= n <= 30:
                off = abs(v - n * b["base"]) / v * 100
                if off <= 1.5:
                    out.append({**b, "count": n, "off_pct": round(off, 2)})
        out.sort(key=lambda m: (m["off_pct"] > 0.5, m["count"], m["off_pct"]))
        return {"ok": True, "value": v, "matches": out[:8], "known": len(self.ind_signatures()["bases"])}

    # ---------------------------------------------------------------- refine or sell
    def _ind_prices(self):
        """{commodity key: {raw, name, id, sell: [{price, place, where}], buy: [...]}} from UEX (+ datarunner overlay)."""
        coms = self._uex.get("commodities")[0]
        rows = self._community.overlay(self._uex.get("commodities_prices_all")[0])
        terms = self._uex.terminals()
        places = self._uex.place_map(self._db.locations)
        by = {}
        for c in coms:
            by[c["id"]] = {"id": c["id"], "name": c.get("name"), "raw": bool(c.get("is_raw")), "sell": [], "buy": []}
        for r in rows:
            c = by.get(r.get("id_commodity"))
            t = terms.get(r.get("id_terminal"))
            if not c or not t:
                continue
            spot = {"place": places.get(r["id_terminal"]), "where": uex.where(t), "system": t.get("star_system_name"),
                    "dist": self._dist_from_you(places.get(r["id_terminal"]))}
            if (r.get("price_sell") or 0) > 0:
                c["sell"].append(dict(spot, price=r["price_sell"]))
            if (r.get("price_buy") or 0) > 0:
                c["buy"].append(dict(spot, price=r["price_buy"]))
        for c in by.values():
            c["sell"].sort(key=lambda x: -x["price"])
            c["buy"].sort(key=lambda x: x["price"])
        return by

    def ind_refine(self, ore):
        """Refine or sell, for one ore: {ok, ore, raw: {name, sell}, refined: {name, sell}, bonus: [{place, where,
        system, value, week, month, dist}], methods: [{name, yield, cost, speed}]}. Prices per SCU; bonus in percent."""
        if not str(ore or "").strip():
            return {"ok": False, "error": "Pick an ore"}

        def run():
            k = _ore_key(ore)
            prices = self._ind_prices()
            raw = refined = None
            for c in prices.values():
                if _ore_key(c["name"]) != k:
                    continue
                if c["raw"] or re.search(r"\((raw|ore)\)", c["name"] or "", re.I):
                    raw = raw or c
                else:
                    refined = refined or c
            try:
                yrows = self._uex.get("refineries_yields")[0]
            except Exception:
                yrows = []
            places = self._uex.place_map(self._db.locations)
            bonus = []
            for y in yrows:
                if _ore_key(y.get("commodity_name")) != k:
                    continue
                place = places.get(y.get("id_terminal"))
                bonus.append({"place": place, "where": y.get("space_station_name") or y.get("city_name") or y.get("outpost_name")
                              or y.get("terminal_name"), "system": y.get("star_system_name"), "value": y.get("value"),
                              "week": y.get("value_week"), "month": y.get("value_month"), "dist": self._dist_from_you(place)})
            bonus.sort(key=lambda b: -(b["value"] or 0))
            try:
                meth = self._uex.get("refineries_methods")[0]
            except Exception:
                meth = []
            word = {1: "Low", 2: "Medium", 3: "High"}
            methods = [{"name": m.get("name"), "yield": word.get(m.get("rating_yield")), "cost": word.get(m.get("rating_cost")),
                        "speed": {1: "Slow", 2: "Medium", 3: "Fast"}.get(m.get("rating_speed"))} for m in meth if m.get("name")]
            pick = lambda c: {"name": c["name"], "sell": c["sell"][:5], "buy": c["buy"][:3]} if c else None
            return {"ok": True, "ore": ore, "raw": pick(raw), "refined": pick(refined), "bonus": bonus[:12], "methods": methods}
        return self._uex_call(run)

    # ---------------------------------------------------------------- salvage
    def ind_salvage_prices(self):
        """Where RMC and Construction Materials sell, best first: {ok, goods: [{code, name, sell: [...]}]}."""
        def run():
            prices = self._ind_prices()
            out = []
            for code, name in SALVAGE_GOODS:
                c = next((x for x in prices.values() if (x["name"] or "").lower() == name.lower()), None) \
                    or next((x for x in prices.values() if name.lower().split()[0] in (x["name"] or "").lower()), None)
                out.append({"code": code, "name": name, "sell": (c or {}).get("sell", [])[:8]})
            return {"ok": True, "goods": out}
        return self._uex_call(run)

    def ind_sellable(self):
        """What you could sell (Industry › Production line › Sell): your inventory, apart from ships, each line with the
        places that pay the most for it. {ok, rows: [{id, name, kind, qty, unit, scu, location, source, pic, ref, sell:
        [{price, where, place, system, dist}]}], priced, error}. price: per SCU for materials, each for items.
        Without UEX the lines still come, just without prices."""
        lines = [x for x in self._p_live("inventory") if (x.get("kind") or "other") != "vehicle" and (x.get("qty") or 0) > 0]
        by, items, err = {}, {}, None
        try:
            for c in self._ind_prices().values():
                by.setdefault(_mk(c["name"]), []).append(c)
        except Exception as e:
            err = str(e)
        if any(x.get("kind") != "commodity" for x in lines) and err is None:
            try:
                terms, places = self._uex.terminals(), self._uex.place_map(self._db.locations)
                for r in self._uex.get("items_prices_all")[0]:
                    if (r.get("price_sell") or 0) <= 0:
                        continue
                    t = terms.get(r.get("id_terminal")) or {}
                    place = places.get(r.get("id_terminal"))
                    spot = {"price": r["price_sell"], "where": uex.where(t) if t else r.get("terminal_name"), "place": place,
                            "system": t.get("star_system_name"), "dist": self._dist_from_you(place)}
                    for k in {r.get("id_item"), _key(r.get("item_name"))}:
                        if k:
                            items.setdefault(k, []).append(spot)
            except Exception as e:
                print("sellable items:", e, flush=True)
        rows = []
        for x in lines:
            unit, com = x.get("unit"), x.get("kind") == "commodity"
            scu = _in_unit(x["qty"], unit or "SCU", "SCU") if com else None
            if com:
                is_raw = bool(re.search(r"\((raw|ore)\)\s*$", x["name"], re.I))
                raw = lambda c: c["raw"] or bool(re.search(r"\((raw|ore)\)", c["name"] or "", re.I))
                cs = by.get(_mk(x["name"])) or []
                spots = [s for c in cs if raw(c) == is_raw for s in c["sell"]]
            else:
                spots = items.get(self._uex_part_id(x.get("ref"), x["name"])) or items.get(_key(x["name"])) or []
            spots = sorted(spots, key=lambda s: (-s["price"], s["dist"] if s["dist"] is not None else 9e15))
            rows.append({k: x.get(k) for k in ("id", "name", "kind", "qty", "unit", "location", "source", "pic", "ref")}
                        | {"scu": scu, "sell": spots[:40]})
        return {"ok": True, "rows": rows, "priced": err is None, "error": err}

    def ind_salvage_rights(self):
        """Adagio Holdings' salvage rights (the game files' PU_SalvageContractor_* contracts): {ok, rights: [{title,
        where, size, buy_in}]}, cheapest first, for the salvage run's "rights cost"."""
        c = getattr(getattr(self, "_files", None), "contracts", None)
        out, seen = [], set()
        for m in ((c.items if c else {}) or {}).values():
            ad = self._adagio_claim(m)
            if not ad or ad["title"] in seen:
                continue
            seen.add(ad["title"])
            mm = self.RE_ADAGIO.match(str(m.get("class_name") or ""))
            out.append({"title": ad["title"], "where": self.ADAGIO_PLANETS.get(mm.group(1), mm.group(1)) if mm else None,
                        "size": self.ADAGIO_SIZES.get(mm.group(2), mm.group(2)) if mm else None, "buy_in": ad.get("buy_in")})
        out.sort(key=lambda r: (r["buy_in"] is None, r["buy_in"] or 0, r["title"]))
        return {"ok": True, "rights": out}

    def ind_salvage_ships(self):
        """My Fleet's salvage ships with their scraper numbers: {ok, ships: [{uid, name, scu, heads, speed, radius, efficiency}]}."""
        out = []
        for s in (self.ind_ships().get("ships") or []):
            if s["kind"] != "salvage":
                continue
            lo = self.fleet_loadout(s["uid"])
            row = {"uid": s["uid"], "name": s["full"], "scu": s.get("scu"), "photo": s.get("photo")}
            if lo.get("ok"):
                heads = [sl for sl in lo.get("slots") or [] if sl.get("type") == "SalvageHead"]
                mods = [sl for sl in lo.get("slots") or [] if sl.get("type") == "SalvageModifier"]
                st = lambda sl: (sl.get("fitted_stats") if sl.get("fitted") else (sl.get("stock") or {}).get("stats")) or {}
                row.update({"heads": len(heads),
                            "modules": [sl.get("fitted") or (sl.get("stock") or {}).get("name") for sl in mods],
                            "speed": max([st(m).get("w_salvage_speed_multiplier") or 0 for m in mods] or [0]) or None,
                            "radius": max([st(m).get("w_radius_multiplier") or 0 for m in mods] or [0]) or None,
                            "efficiency": max([st(m).get("w_extraction_efficiency") or 0 for m in mods] or [0]) or None})
            out.append(row)
        return {"ok": True, "ships": out}

    # ---------------------------------------------------------------- wreck sightings (server: industry.py)
    def ind_wrecks(self):
        """Wrecks players reported, newest first: {ok, wrecks: [{id, place, system, size, ship, region, at, by_me}],
        keep_h}, or {ok: False, unavailable: true} on a server without them yet."""
        com = getattr(self, "_community", None)
        if not com:
            return {"ok": False, "unavailable": True, "wrecks": []}
        try:
            r = com.industry(self._account_token(), "wrecks")
        except Exception as e:
            return {"ok": False, "error": str(e), "wrecks": []}
        if r.get("status") == "unavailable":
            return {"ok": False, "unavailable": True, "wrecks": []}
        if r.get("status") != "ok":
            return {"ok": False, "error": r.get("message") or "Couldn't load wreck sightings", "wrecks": []}
        return {"ok": True, "wrecks": r.get("wrecks") or [], "keep_h": r.get("keep_h") or 6}

    def ind_wreck_report(self, place, details=None):
        """Report a wreck: place (a map place or what you'd call it), details {size, ship, region, note, system}."""
        tok, com = self._account_token(), getattr(self, "_community", None)
        if not tok:
            return {"ok": False, "error": "Sign in to your Quantum account to report wrecks"}
        if not str(place or "").strip():
            return {"ok": False, "error": "Where is it?"}
        d = details if isinstance(details, dict) else {}
        body = {"place": str(place).strip()[:80], "size": str(d.get("size") or "")[:12] or None,
                "ship": str(d.get("ship") or "")[:60] or None, "region": str(d.get("region") or "")[:8] or None,
                "note": str(d.get("note") or "")[:200] or None, "system": str(d.get("system") or "")[:20] or None}
        try:
            r = com.industry(tok, "wreck/report", body)
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if r.get("status") == "unavailable":
            return {"ok": False, "unavailable": True, "error": "The Quantum server doesn't keep wreck sightings yet."}
        if r.get("status") != "ok":
            return {"ok": False, "error": r.get("message") or "Couldn't send it"}
        return {"ok": True, "wreck": r.get("wreck")}

    def ind_wreck_withdraw(self, wid):
        tok, com = self._account_token(), getattr(self, "_community", None)
        if not tok or not com:
            return {"ok": False, "error": "Sign in first"}
        r = com.industry(tok, "wreck/withdraw", {"id": wid})
        return {"ok": r.get("status") == "ok", "error": r.get("message")}

    # ---------------------------------------------------------------- crafting
    def _ind_held(self, name, kind, unit):
        """How much of something your inventory holds, in unit (SCU for resources, pieces for items)."""
        k, ok = _key(name), _ore_key(name)
        tot = 0.0
        for x in self._p_live("inventory"):
            if _key(x.get("name")) != k and not (kind == "resource" and _ore_key(x.get("name")) == ok):
                continue
            v = _in_unit(x.get("qty") or 0, x.get("unit"), unit) if (x.get("unit") and unit) else (x.get("qty") or 0)
            tot += v or 0
        return round(tot, 3)

    def ind_craft_check(self, ingredients, times=1):
        """Can I craft it? ingredients: a blueprint's (or a queue's, added up) [{name, kind, scu, qty}], times: how
        many to make. -> {ok, rows: [{name, kind, need, have, missing, unit}], ready: bool, missing_n}"""
        try:
            times = max(1, int(times or 1))
        except (TypeError, ValueError):
            times = 1
        rows = []
        for i in ingredients or []:
            if not isinstance(i, dict) or not i.get("name"):
                continue
            res = i.get("kind") == "resource" or (not i.get("kind") and i.get("scu") is not None)
            per = _num(i.get("scu") if res else (i.get("qty") or 1), 0, 10 ** 9) or 0
            unit = "SCU" if res else None
            need = round(per * times, 4)
            have = self._ind_held(i["name"], "resource" if res else "item", unit)
            rows.append({"name": i["name"], "kind": "resource" if res else "item", "need": need, "have": have,
                         "missing": round(max(0.0, need - have), 4), "unit": unit, "uuid": i.get("uuid")})
        return {"ok": True, "rows": rows, "ready": bool(rows) and all(r["missing"] <= 1e-9 for r in rows),
                "missing_n": sum(1 for r in rows if r["missing"] > 1e-9), "times": times}

    def ind_craft_ready(self):
        """Every blueprint whose materials you have for one, by the id the page uses (its uuid, else its name).
        -> {ok, ids}. Each is checked by itself: two that need the same ore can both be on the list."""
        try:
            items = self._gear.items("blueprints").get("items") or []
        except Exception as e:
            return {"ok": False, "error": f"Couldn't load the blueprints ({e})"}
        held, ids = {}, []
        for b in items:
            L = [i for i in b.get("ingredients") or [] if isinstance(i, dict) and i.get("name")]
            for i in L:
                res = i.get("kind") == "resource" or (not i.get("kind") and i.get("scu") is not None)
                need = _num(i.get("scu") if res else (i.get("qty") or 1), 0, 10 ** 9) or 0
                k = (i["name"], res)
                if k not in held:
                    held[k] = self._ind_held(i["name"], "resource" if res else "item", "SCU" if res else None)
                if need - held[k] > 1e-9:
                    break
            else:
                if L:
                    ids.append(str(b.get("uuid") or b.get("name") or ""))
        return {"ok": True, "ids": ids}

    def ind_craft_compare(self, out_uuid=None, name=None, ingredients=None, times=1):
        """Craft or buy: the cheapest shop price for what a blueprint makes, and what its ingredients are worth
        (resources at the best price a terminal pays for them, items at their cheapest shop price).
        -> {ok, buy: {price, where, place} | None, materials: [{name, value, how}], materials_total, known_all}"""
        def run():
            times_ = max(1, int(times or 1))
            prices = self._ind_prices()
            by_key = {}
            for c in prices.values():
                by_key.setdefault(_ore_key(c["name"]), []).append(c)
            cache = {}
            buy = None
            kinds = list(self.SHOP_GEAR.keys())
            for kd in kinds:
                e = {"id": f"x-{kd}", "kind": kd, "uuid": out_uuid, "name": name}
                sp = self._shop_spots(e, cache) if out_uuid else []
                if sp:
                    buy = min(sp, key=lambda s: s.get("price") or 9e12)
                    break
            if not buy and (out_uuid or name):
                sp = self._shop_spots({"id": "x-comp", "kind": "component", "uuid": out_uuid, "name": name}, cache)
                if sp:
                    buy = min(sp, key=lambda s: s.get("price") or 9e12)
            mats, total, known = [], 0.0, True
            for i in ingredients or []:
                if not isinstance(i, dict) or not i.get("name"):
                    continue
                res = i.get("kind") == "resource" or (not i.get("kind") and i.get("scu") is not None)
                amt = (_num(i.get("scu") if res else (i.get("qty") or 1), 0, 10 ** 9) or 0) * times_
                val, how = None, None
                if res:
                    cs = by_key.get(_ore_key(i["name"])) or []
                    best_sell = max((c["sell"][0]["price"] for c in cs if c["sell"]), default=None)
                    best_buy = min((c["buy"][0]["price"] for c in cs if c["buy"]), default=None)
                    if best_buy:
                        val, how = best_buy * amt, "to buy"
                    elif best_sell:
                        val, how = best_sell * amt, "if sold"
                else:
                    for kd in kinds + ["component"]:
                        sp = self._shop_spots({"id": f"m-{kd}-{i['name']}", "kind": kd, "uuid": i.get("uuid"), "name": i["name"]}, cache) \
                            if i.get("uuid") else []
                        if sp:
                            val, how = min(s.get("price") or 9e12 for s in sp) * amt, "to buy"
                            break
                if val is None:
                    known = False
                else:
                    total += val
                mats.append({"name": i["name"], "amount": amt, "unit": "SCU" if res else None,
                             "value": round(val) if val is not None else None, "how": how})
            return {"ok": True, "buy": {k: buy.get(k) for k in ("price", "where", "place", "shop", "system")} if buy else None,
                    "buy_total": round((buy or {}).get("price", 0) * times_) if buy else None,
                    "materials": mats, "materials_total": round(total), "known_all": known, "times": times_}
        return self._uex_call(run)

    def ind_craftq(self):
        """Your craft queue: {ok, items: [{id, uuid, name, qty}], sync}."""
        self._p_maybe_sync("craftq")
        return {"ok": True, "items": self._p_live("craftq"), "sync": self._p_state("craftq")}

    def ind_craftq_set(self, uuid, name, qty):
        """Put a blueprint in the queue (qty > 0) or take it out (qty 0)."""
        if not uuid and not name:
            return {"ok": False, "error": "Which blueprint?"}
        try:
            qty = max(0, min(999, int(qty)))
        except (TypeError, ValueError):
            return {"ok": False, "error": "How many?"}
        items = self._p("craftq")["items"]
        old = next((x for x in items if not x.get("deleted") and (x.get("uuid") or x.get("name")) == (uuid or name)), None)
        if qty == 0:
            if old:
                old.update({"deleted": True, "updated": _ms()})
        elif old:
            old.update({"qty": qty, "updated": _ms()})
        else:
            items.insert(0, {"id": "q" + secrets.token_hex(5), "uuid": uuid, "name": str(name or "")[:100], "qty": qty,
                             "added": int(time.time()), "updated": _ms()})
        self._p_changed("craftq")
        return self.ind_craftq()

    def ind_craftq_clear(self):
        for x in self._p("craftq")["items"]:
            if not x.get("deleted"):
                x.update({"deleted": True, "updated": _ms()})
        self._p_changed("craftq")
        return self.ind_craftq()

    # ---------------------------------------------------------------- industry earnings (Overview, org payouts)
    @staticmethod
    def _ind_kind(e):
        """"mining" | "salvage" | None for an earnings-log line: what was sold first, else the ship it was sold from."""
        if e.get("delta", 0) <= 0 or e.get("src") == "refund" or e.get("code"):
            return None
        sold = e.get("sold")
        if sold == "ore":
            return "mining"
        if sold == "salvage":
            return "salvage"
        if sold:
            return None
        ship = e.get("ship") or ""
        if MINING_SHIP_RX.search(ship):
            return "mining"
        if SALVAGE_SHIP_RX.search(ship):
            return "salvage"
        return None

    def ind_stats(self):
        """Ore and salvage sales from your earnings log: {ok, today, week, by_kind: {mining, salvage}, sessions:
        [{started, hours, earned, per_hour}], recent: [{t, delta, kind, ship}]}."""
        s = getattr(self, "_sess", None)
        if not s:
            return {"ok": True, "today": 0, "week": 0, "by_kind": {}, "sessions": [], "recent": [], "telemetry": False}
        with s.lock:
            log = list(s.log)
            hist = list(s.history) + ([dict(s.s)] if s.s.get("started") else [])
        now = time.time()
        lt = time.localtime(now)
        day0 = time.mktime((lt.tm_year, lt.tm_mon, lt.tm_mday, 0, 0, 0, 0, 0, -1))
        ind = [(e, self._ind_kind(e)) for e in log]
        ind = [(e, k) for e, k in ind if k]
        by = {"mining": {"today": 0, "week": 0}, "salvage": {"today": 0, "week": 0}}
        for e, k in ind:
            if e["t"] >= day0:
                by[k]["today"] += e["delta"]
            if e["t"] >= now - 7 * 86400:
                by[k]["week"] += e["delta"]
        sess = []
        for h in hist[-20:]:
            earned = sum(e["delta"] for e, k in ind if e.get("session") == h.get("started"))
            hrs = (h.get("in_game_s") or 0) / 3600
            if earned > 0:
                sess.append({"started": h.get("started"), "hours": round(hrs, 2), "earned": earned,
                             "per_hour": round(earned / hrs) if hrs >= 0.25 else None})
        return {"ok": True, "today": sum(v["today"] for v in by.values()), "week": sum(v["week"] for v in by.values()),
                "by_kind": by, "sessions": sess[::-1][:6],
                "recent": [{"t": e["t"], "delta": e["delta"], "kind": k, "ship": e.get("ship")} for e, k in ind[-12:][::-1]],
                "telemetry": True}

    def ind_earned_between(self, t0, t1=None, kind="industry"):
        """aUEC that came in between t0 and t1 (unix s): kind "industry" (ore and salvage sales) or "all" (every rise).
        For an org op's payout: {ok, total, n}."""
        s = getattr(self, "_sess", None)
        if not s:
            return {"ok": True, "total": 0, "n": 0}
        t1 = t1 or time.time()
        with s.lock:
            log = list(s.log)
        L = [e for e in log if t0 <= e["t"] <= t1 and e["delta"] > 0 and e.get("src") != "refund"
             and (kind == "all" or self._ind_kind(e))]
        return {"ok": True, "total": sum(e["delta"] for e in L), "n": len(L)}


# ===================================================================== Profit (Industry › Profit)
# What pays: the best mining for how common each material is, whether refining is worth it (from your own refinery
# orders), whether crafting a blueprint makes money and where to sell what it makes (a shop or a player on the
# Quantum Marketplace), and the profit your operations actually made (income from your aUEC balance, through the
# game's telemetry, less their costs). Operations are kept in settings.json ("ind_ops", in the backup).
OPS_MAX = 300
OP_KINDS = ("mining", "salvage", "crafting", "hauling", "other")
METHOD_LABEL = {"ship": "Ship mining", "roc": "Vehicle mining (ROC)", "hand": "Hand mining"}


def _mk(name):
    """A material's key across UEX, the wiki and the planets' lists: Aluminium = Aluminum, Quantainium = Quantanium."""
    k = _ore_key(name)
    return {"aluminium": "aluminum", "quantainium": "quantanium"}.get(k, k)


def _avail_factor(n_places, chance):
    """How easy a material is to come by, 0..1: the share of a deposit's rocks it makes up at its best place when the
    wiki's resource data has it, else how many planets and moons list it (1 place 0.35, 2-3 0.6, 4+ 1)."""
    if chance:
        return max(0.05, min(1.0, float(chance)))
    return 0.35 if n_places <= 1 else 0.6 if n_places <= 3 else 1.0


def _median(xs):
    xs = sorted(x for x in xs if isinstance(x, (int, float)))
    if not xs:
        return None
    m = len(xs) // 2
    return xs[m] if len(xs) % 2 else (xs[m - 1] + xs[m]) / 2


class ProfitMixin:
    # ---------------------------------------------------------------- your refinery history
    def _rf_history(self, ore=None):
        """Your collected refinery orders boiled down: {all: {n, ratio, cost_scu, minutes}, by_method: {method: ...}}.
        ratio: refined SCU out per raw SCU in; cost_scu: aUEC per raw SCU; minutes: how long it took. ore: only orders
        with that ore (falls back to all of them when there are none)."""
        try:
            orders = [o for o in self._p_live("refinery") if not o.get("deleted")]
        except Exception:
            orders = []

        def boil(rows):
            qin = qout = cost = 0.0
            mins, n, costed_in = [], 0, 0.0
            for o in rows:
                ores = [r for r in o.get("ores") or [] if (r.get("unit") or "SCU").upper() == "SCU" and r.get("qty")]
                got = [r for r in ores if r.get("yield")]
                if not got:
                    continue
                i, y = sum(float(r["qty"]) for r in got), sum(float(r["yield"]) for r in got)
                if i <= 0:
                    continue
                n += 1
                qin, qout = qin + i, qout + y
                if isinstance(o.get("cost"), (int, float)):
                    cost, costed_in = cost + o["cost"], costed_in + sum(float(r["qty"]) for r in ores)
                if o.get("ready_at") and o.get("started"):
                    mins.append((o["ready_at"] - o["started"]) / 60)
            if not n:
                return None
            return {"n": n, "ratio": round(qout / qin, 3), "cost_scu": round(cost / costed_in, 1) if costed_in else None,
                    "minutes": round(_median(mins)) if mins else None}

        pick = orders
        if ore:
            k = _mk(ore)
            mine = [o for o in orders if any(_mk(r.get("name")) == k for r in o.get("ores") or [])]
            pick = mine or orders
        by = {}
        for o in pick:
            by.setdefault(o.get("method") or "Unknown", []).append(o)
        return {"all": boil(pick), "by_method": {m: b for m, b in ((m, boil(r)) for m, r in by.items()) if b},
                "for_ore": bool(ore) and pick is not orders}

    def _hourly(self):
        """Your usual aUEC an hour from industry (the median of your sessions' rates), or None."""
        try:
            st = self.ind_stats()
        except Exception:
            return None
        return _median([s.get("per_hour") for s in st.get("sessions") or [] if s.get("per_hour")])

    def _cm_cached(self, name):
        """The wiki's places for a material if already looked up (never fetched here), or None."""
        g = getattr(self, "_gear", None)
        if not g:
            return None
        for n in dict.fromkeys([name, name.replace("Aluminum", "Aluminium"), name.replace("Aluminium", "Aluminum")]):
            try:
                f = g._file("cm_" + n.lower())
                if f.exists():
                    d = json.loads(f.read_text(encoding="utf-8"))
                    if d and d.get("sources"):
                        return d
            except Exception:
                pass
        return None

    def _cm_warm(self, names):
        """Look the wiki's places up for these materials in the background (so the next look has their odds)."""
        if getattr(self, "_cm_busy", False):
            return True
        todo = [n for n in names if self._cm_cached(n) is None and n not in getattr(self, "_cm_tried", set())]
        if not todo:
            return False
        self._cm_busy = True
        self._cm_tried = getattr(self, "_cm_tried", set())

        def run():
            try:
                for n in todo[:12]:
                    self._cm_tried.add(n)
                    try:
                        self._gear.commodity_sources(n)
                    except Exception:
                        pass
            finally:
                self._cm_busy = False
        threading.Thread(target=run, daemon=True, name="cm-warm").start()
        return True

    # ---------------------------------------------------------------- the best mining
    def ind_profit_mining(self, method="ship", system=None):
        """Materials ranked by what they're worth and how common they are: {ok, method, system, rows: [{name, value,
        how, raw, refined, places, systems, best: {name, place, chance, quality}, avail, score}], spots: [{body, system,
        place, ores: [...], score}], ratio, loading}. value: aUEC per SCU mined (refined at your own yield when you've
        logged refinery orders, else the refined price before losses, flagged)."""
        method = method if method in METHOD_LABEL else "ship"

        def run():
            cat = (self.resource_catalog().get("kinds") or {}).get(method) or {}
            prices = self._ind_prices()
            by = {}
            for c in prices.values():
                by.setdefault(_mk(c["name"]), []).append(c)
            hist = (self._rf_history() or {}).get("all")
            ratio = hist["ratio"] if hist else None
            cost_scu = (hist or {}).get("cost_scu") or 0
            sys_ = system if system in SYSTEMS else None
            rows, need_wiki = [], []
            for name, bodies in cat.items():
                bs = [b for b in bodies if not sys_ or b.get("system") == sys_]
                if not bs:
                    continue
                cs = by.get(_mk(name)) or []
                raw = max((x["sell"][0] for x in cs if x["sell"] and (x["raw"] or re.search(r"\((raw|ore)\)", x["name"] or "", re.I))),
                          key=lambda s_: s_["price"], default=None)
                ref = max((x["sell"][0] for x in cs if x["sell"] and not (x["raw"] or re.search(r"\((raw|ore)\)", x["name"] or "", re.I))),
                          key=lambda s_: s_["price"], default=None)
                value, how = None, None
                if method == "ship":
                    if ref and ratio:
                        value, how = ref["price"] * ratio - cost_scu, "refined at your yield"
                    elif ref:
                        value, how = ref["price"], "refined, before refining losses"
                    if raw and (value is None or raw["price"] > value):
                        value, how = raw["price"], "sold raw"
                else:
                    best = max([x for x in (raw, ref) if x], key=lambda s_: s_["price"], default=None)
                    if best:
                        value, how = best["price"], "sold as mined"
                cm = self._cm_cached(name)
                chance = best_src = None
                names = []                                  # what its best spot is called, best guess first
                srcs = []
                if cm:
                    srcs = [x for x in cm.get("sources") or [] if not sys_ or re.sub(r"\s+System$", "", str(x.get("system") or "")) == sys_]
                    if srcs:
                        top = max(srcs, key=lambda x: x.get("chance") or 0)
                        chance = top.get("chance")
                        names = [top.get("name"), top.get("display"), top.get("parent")]
                        best_src = {"name": top.get("display") or top.get("name"), "chance": chance, "quality": top.get("quality")}
                elif value:
                    need_wiki.append((value, name))
                if not best_src:
                    b0 = bs[0]
                    names = [b0["body"]]
                    best_src = {"name": b0["body"] + (" (caves)" if b0.get("caves") else ""), "chance": None, "quality": None}
                p = next((x for x in (self._named_place(n, sys_)[0] for n in names if n) if x), None)
                if not p:
                    # a belt or field that isn't on the map: the next best place it's found that is
                    in_ = lambda x: re.sub(r"\s+System$", "", str(x.get("system") or ""))
                    home = in_(max(srcs, key=lambda x: x.get("chance") or 0)) if srcs else in_(bs[0])
                    alts = [(in_(x) != home, -(x.get("chance") or 0), x.get("name")) for x in srcs] + \
                           [(in_(b) != home, 0, b["body"]) for b in bs]          # the same system first, then the best odds
                    for n in [a[2] for a in sorted(alts, key=lambda a: a[:2])]:
                        p = self._named_place(n, sys_)[0] if n else None
                        if p:
                            best_src["instead"] = n
                            break
                best_src["place"] = p
                avail = _avail_factor(len(bs), chance)
                rows.append({"name": name, "value": round(value) if value else None, "how": how,
                             "raw": raw and {"price": raw["price"], "where": raw["where"]},
                             "refined": ref and {"price": ref["price"], "where": ref["where"]},
                             "places": len(bs), "systems": sorted({b.get("system") for b in bs if b.get("system")}),
                             "bodies": [b["body"] for b in bs][:12], "best": best_src, "avail": round(avail, 2),
                             "score": round((value or 0) * avail)})
            rows.sort(key=lambda r: (-(r["score"] or 0), r["name"]))
            # the best places: each planet or moon by its best material's score, and how many paying ones it has
            spots = {}
            for r in rows:
                if not r["value"]:
                    continue
                for b in r["bodies"]:
                    sp = spots.setdefault(b, {"body": b, "ores": [], "score": 0})
                    sp["ores"].append(r["name"])
                    sp["score"] = max(sp["score"], r["score"])
            for sp in spots.values():
                L = self._db.bodies.get(sp["body"])
                sp["system"] = getattr(L, "system", None)
                sp["place"], b_ = self._named_place(sp["body"])
                sp["system"] = sp["system"] or getattr(self._db.bodies.get(b_), "system", None)
                sp["dist"] = self._dist_from_you(sp["place"]) if sp["place"] else None
            top = sorted(spots.values(), key=lambda x: (-x["score"], -len(x["ores"])))[:8]
            need_wiki.sort(reverse=True)
            loading = self._cm_warm([n for _, n in need_wiki])
            return {"ok": True, "method": method, "method_label": METHOD_LABEL[method], "system": sys_, "rows": rows,
                    "spots": top, "ratio": ratio, "cost_scu": cost_scu or None, "refine_n": (hist or {}).get("n", 0),
                    "loading": bool(loading)}
        return self._uex_call(run)

    # ---------------------------------------------------------------- is refining worth it?
    def ind_profit_refine(self, ore, scu=None):
        """Refine or sell raw, from your own refinery orders: {ok, ore, scu, raw, refined, hourly, options: [{method,
        n, ratio, cost, minutes, out_scu, value, gain, per_hour, trip_min}], bonus, breakeven_ratio}."""
        r = self.ind_refine(ore)
        if not r.get("ok"):
            return r
        try:
            scu = float(scu) if scu not in (None, "") else None
        except (TypeError, ValueError):
            scu = None
        raw = (r.get("raw") or {}).get("sell") or []
        ref = (r.get("refined") or {}).get("sell") or []
        rawp, refp = (raw[0]["price"] if raw else None), (ref[0]["price"] if ref else None)
        hist = self._rf_history(ore) or {}
        hourly = self._hourly()
        opts = []
        for m, h in sorted((hist.get("by_method") or {}).items(), key=lambda x: -x[1]["n"]):
            o = {"method": m, "n": h["n"], "ratio": h["ratio"], "cost_scu": h["cost_scu"], "minutes": h["minutes"]}
            if scu and refp:
                o["out_scu"] = round(scu * h["ratio"], 2)
                o["value"] = round(o["out_scu"] * refp)
                o["cost"] = round(scu * (h["cost_scu"] or 0))
                o["gain"] = round(o["value"] - o["cost"] - (scu * rawp if rawp else 0))
                if h["minutes"]:
                    o["per_hour"] = round(o["gain"] / max(h["minutes"] / 60, 0.1))
                # the wait itself is free (you do other things); the trip back to collect it isn't
                if hourly and o["gain"] > 0:
                    o["trip_min"] = round(o["gain"] / hourly * 60)
            opts.append(o)
        opts.sort(key=lambda o: -(o.get("gain") or 0))
        cost_hint = (hist.get("all") or {}).get("cost_scu") or 0
        be = round((rawp + cost_hint) / refp, 3) if rawp and refp else None
        return {"ok": True, "ore": r.get("ore"), "scu": scu, "raw": raw[0] if raw else None, "refined": ref[0] if ref else None,
                "refined_name": (r.get("refined") or {}).get("name"), "hourly": round(hourly) if hourly else None,
                "options": opts, "overall": hist.get("all"), "own_ore": bool(hist.get("for_ore")),
                "bonus": (r.get("bonus") or [])[:5], "breakeven_ratio": be}

    # ---------------------------------------------------------------- is crafting it worth it, and where to sell it?
    def _item_sell_best(self, uuid, name):
        """The best a shop pays for an item (UEX price_sell), or None."""
        iid = self._uex_part_id(uuid, name)
        if not iid:
            return None
        try:
            terms = self._uex.terminals()
            rows = self._uex.get("items_prices_all")[0]
        except Exception:
            return None
        best = None
        for x in rows:
            if x.get("id_item") == iid and (x.get("price_sell") or 0) > 0 and (not best or x["price_sell"] > best["price"]):
                t = terms.get(x.get("id_terminal")) or {}
                best = {"price": x["price_sell"], "where": uex.where(t) if t else x.get("terminal_name"), "system": t.get("star_system_name")}
        return best

    def _market_prices(self, name):
        """What players ask for it on the Quantum Marketplace: {n, low, median, listings: [{price, qty, seller, id}]}."""
        if not name or not hasattr(self, "pm"):
            return None
        try:
            r = self.pm("browse?kind=item&q=" + urllib.parse.quote(str(name)[:60]))
        except Exception:
            return None
        if not r.get("ok"):
            return {"error": r.get("error"), "signed_in": r.get("signed_in")}
        k = re.sub(r"[^a-z0-9]", "", str(name).lower())
        out = []
        for L in r.get("listings") or []:
            if L.get("unit") == "quote" or not isinstance(L.get("price"), (int, float)):
                continue
            if k not in re.sub(r"[^a-z0-9]", "", str(L.get("title") or "").lower()):
                continue
            out.append({"id": L.get("id"), "price": L["price"], "qty": L.get("qty"), "mine": bool(L.get("mine")),
                        "seller": (L.get("seller") or {}).get("name"), "unit": L.get("unit")})
        others = [x["price"] for x in out if not x["mine"]]
        return {"n": len(out), "low": min(others) if others else None, "median": _median(others), "listings": out[:6]}

    def ind_profit_craft(self, uuid=None, name=None, ingredients=None, times=1, have_mats=False):
        """Craft it for profit? {ok, name, times, cost: {buy, sell, used}, shop_buy, shop_sell, market, player_price,
        channels: [{key, label, price, note}], best, profit, verdict}. have_mats: the materials are yours already (what
        they'd sell for is the cost), else what buying them costs."""
        cmp = self.ind_craft_compare(out_uuid=uuid, name=name, ingredients=ingredients, times=times)
        if not cmp.get("ok"):
            return cmp
        times_ = cmp.get("times") or 1

        def run():
            prices = self._ind_prices()
            by = {}
            for c in prices.values():
                by.setdefault(_mk(c["name"]), []).append(c)
            sell_total, known_sell = 0.0, True
            for i in ingredients or []:
                if not isinstance(i, dict) or not i.get("name"):
                    continue
                res = i.get("kind") == "resource" or (not i.get("kind") and i.get("scu") is not None)
                amt = (_num(i.get("scu") if res else (i.get("qty") or 1), 0, 10 ** 9) or 0) * times_
                cs = by.get(_mk(i["name"])) or []
                best = max((c["sell"][0]["price"] for c in cs if c["sell"]), default=None)
                if best is None:
                    known_sell = False
                else:
                    sell_total += best * amt
            return round(sell_total), known_sell
        try:
            sell_total, known_sell = run()
        except Exception:
            sell_total, known_sell = None, False
        buy_total = cmp.get("materials_total")
        used = sell_total if have_mats and sell_total is not None else buy_total
        shop_buy = (cmp.get("buy") or {}).get("price")
        shop_sell = self._item_sell_best(uuid, name)
        market = self._market_prices(name)
        # what a player will pay for one: no more than a shop sells it for, and about what others ask for it
        ceiling = shop_buy
        med = (market or {}).get("median")
        player = min(x for x in (ceiling, med) if x) if (ceiling or med) else None
        channels = []
        if shop_sell:
            channels.append({"key": "shop", "label": f"Sell to a shop ({shop_sell['where']})", "price": shop_sell["price"] * times_,
                             "note": "Paid at once"})
        if player:
            how = ("what other players ask" if med and (not ceiling or med <= ceiling) else "a little under the shop price players can buy it at")
            each = player if med and (not ceiling or med <= ceiling) else round(ceiling * 0.95)
            channels.append({"key": "player", "label": "Sell to a player (Quantum Marketplace)", "price": each * times_,
                             "note": f"Priced at {how}. Takes a buyer, and escrow is optional over 1M aUEC"})
        if sell_total:
            channels.append({"key": "mats", "label": "Don't craft: sell the materials", "price": sell_total,
                             "note": "What the materials fetch at the best terminals" + ("" if known_sell else " (some have no price)")})
        best = max([c for c in channels if c["key"] != "mats"], key=lambda c: c["price"], default=None)
        profit = (best["price"] - used) if best and used is not None else None
        if best is None:
            verdict = "No shop buys it and nobody prices it yet: crafting it is for your own use."
        elif profit is not None and profit > 0:
            via = "a player" if best["key"] == "player" else "a shop"
            verdict = f"Crafting pays: about {round(profit):,} aUEC more than it costs, selling to {via}."
        else:
            verdict = "Crafting doesn't pay at these prices: " + ("the materials are worth more sold as they are." if have_mats else "buying the materials costs more than it sells for.")
        mats_better = bool(have_mats and sell_total and best and sell_total > best["price"])
        return {"ok": True, "name": name, "times": times_, "cost": {"buy": buy_total, "sell": sell_total, "used": used,
                "known_buy": cmp.get("known_all"), "known_sell": known_sell}, "materials": cmp.get("materials"),
                "shop_buy": shop_buy and {"price": shop_buy, "where": (cmp.get("buy") or {}).get("where")},
                "shop_sell": shop_sell, "market": market, "channels": sorted(channels, key=lambda c: -c["price"]),
                "best": best and best["key"], "profit": round(profit) if profit is not None else None,
                "verdict": verdict, "mats_better": mats_better}

    # ---------------------------------------------------------------- operations and what they made
    def _ops(self):
        ops = self._settings.get("ind_ops")
        if not isinstance(ops, list):
            ops = self._settings["ind_ops"] = []
        return ops

    def _op_view(self, op, log):
        t0, t1 = op.get("started") or 0, op.get("ended") or time.time()
        kind = op.get("kind") or "other"
        win = [e for e in log if t0 <= e.get("t", 0) <= t1]
        if kind in ("mining", "salvage"):
            inc = [e for e in win if e.get("delta", 0) > 0 and self._ind_kind(e) == kind]
        else:
            inc = [e for e in win if e.get("delta", 0) > 0 and e.get("src") != "refund"]
        auto_in = sum(e["delta"] for e in inc)
        spent = sum(-e["delta"] for e in win if e.get("delta", 0) < 0) if op.get("count_spend", True) else 0
        rf = 0
        if kind == "mining":
            try:
                rf = sum(o.get("cost") or 0 for o in self._p_live("refinery") if t0 <= (o.get("started") or 0) <= t1)
            except Exception:
                rf = 0
        man_in = sum(x.get("amount") or 0 for x in op.get("income") or [])
        man_cost = sum(x.get("amount") or 0 for x in op.get("costs") or [])
        income = auto_in + man_in
        # refinery fees are paid at the terminal and show as a balance drop too: counted once
        costs = man_cost + max(spent, rf)
        hrs = max((t1 - t0) / 3600, 1 / 60)
        profit = income - costs
        crew = max(1, int(op.get("crew") or 1))
        return {**op, "costs_list": list(op.get("costs") or []), "income_list": list(op.get("income") or []),
                "running": not op.get("ended"), "hours": round(hrs, 2), "income_auto": auto_in, "income_manual": man_in,
                "spent_auto": spent, "refinery": rf, "costs_manual": man_cost, "income": income, "costs": costs,
                "profit": profit, "per_hour": round(profit / hrs) if hrs >= 0.1 else None, "per_crew": round(profit / crew),
                "sales": len(inc)}

    def ind_ops(self):
        """Your operations, newest first, each with what it made: {ok, ops, totals: {all, week, by_kind}, telemetry}."""
        s = getattr(self, "_sess", None)
        log = []
        if s:
            with s.lock:
                log = list(s.log)
        ops = [self._op_view(o, log) for o in self._ops() if isinstance(o, dict)]
        ops.sort(key=lambda o: -(o.get("started") or 0))
        done = [o for o in ops if not o["running"]]
        wk = time.time() - 7 * 86400
        by = {}
        for o in done:
            b = by.setdefault(o.get("kind") or "other", {"profit": 0, "n": 0, "hours": 0})
            b["profit"] += o["profit"]
            b["n"] += 1
            b["hours"] += o["hours"]
        for b in by.values():
            b["per_hour"] = round(b["profit"] / b["hours"]) if b["hours"] >= 0.25 else None
        return {"ok": True, "ops": ops, "kinds": list(OP_KINDS), "telemetry": bool(s),
                "totals": {"all": sum(o["profit"] for o in done), "week": sum(o["profit"] for o in done if (o.get("ended") or 0) >= wk),
                           "n": len(done), "by_kind": by}}

    def ind_op_start(self, kind="mining", name="", crew=1):
        ops = self._ops()
        if any(not o.get("ended") for o in ops):
            return {"ok": False, "error": "Finish the operation that's running first"}
        kind = kind if kind in OP_KINDS else "other"
        try:
            crew = max(1, min(100, int(crew or 1)))
        except (TypeError, ValueError):
            crew = 1
        ops.insert(0, {"id": "op" + secrets.token_hex(4), "kind": kind,
                       "name": str(name or "").strip()[:60] or f"{kind.capitalize()} run", "crew": crew,
                       "started": int(time.time()), "ended": None, "costs": [], "income": [], "count_spend": True, "note": ""})
        del ops[OPS_MAX:]
        self._save_settings()
        return self.ind_ops()

    def ind_op_finish(self, oid):
        o = next((x for x in self._ops() if x.get("id") == oid), None)
        if not o:
            return {"ok": False, "error": "That operation isn't there any more"}
        o["ended"] = int(time.time())
        self._save_settings()
        return self.ind_ops()

    def ind_op_update(self, oid, fields):
        """Change an operation: name, crew, note, kind, count_spend, started/ended (unix s), costs/income ([{label, amount}])."""
        o = next((x for x in self._ops() if x.get("id") == oid), None)
        if not o or not isinstance(fields, dict):
            return {"ok": False, "error": "That operation isn't there any more"}
        if "name" in fields:
            o["name"] = str(fields["name"] or "").strip()[:60] or o.get("name")
        if "note" in fields:
            o["note"] = str(fields["note"] or "").strip()[:300]
        if fields.get("kind") in OP_KINDS:
            o["kind"] = fields["kind"]
        if "count_spend" in fields:
            o["count_spend"] = bool(fields["count_spend"])
        if "crew" in fields:
            try:
                o["crew"] = max(1, min(100, int(fields["crew"])))
            except (TypeError, ValueError):
                pass
        for k in ("started", "ended"):
            if k in fields:
                v = fields[k]
                if v is None and k == "ended":
                    continue
                if isinstance(v, (int, float)) and 1.5e9 < v < time.time() + 60:
                    o[k] = int(v)
        if o.get("ended") and o["ended"] < o["started"]:
            return {"ok": False, "error": "It can't end before it started"}
        for k in ("costs", "income"):
            if isinstance(fields.get(k), list):
                amt = lambda x: _num(str(x.get("amount") or "").replace(",", "").replace(" ", ""), 0, 10 ** 11)  # noqa: E731
                o[k] = [{"label": str(x.get("label") or "")[:60] or ("Cost" if k == "costs" else "Income"), "amount": int(amt(x))}
                        for x in fields[k][:30] if isinstance(x, dict) and amt(x)]
        self._save_settings()
        return self.ind_ops()

    def ind_op_delete(self, oid):
        ops = self._ops()
        ops[:] = [x for x in ops if x.get("id") != oid]
        self._save_settings()
        return self.ind_ops()

    def ind_op_from_session(self, started):
        """Turn one of your game sessions (Overview's list) into an operation, to keep and add costs to."""
        s = getattr(self, "_sess", None)
        if not s:
            return {"ok": False, "error": "Turn on Game telemetry to count sessions"}
        with s.lock:
            hist = list(s.history) + ([dict(s.s)] if s.s.get("started") else [])
        h = next((x for x in hist if x.get("started") == started), None)
        if not h:
            return {"ok": False, "error": "That session isn't kept any more"}
        if any(o.get("from_session") == started for o in self._ops()):
            return {"ok": False, "error": "That session is already an operation"}
        end = h.get("last") or (started + (h.get("in_game_s") or 0))
        self._ops().insert(0, {"id": "op" + secrets.token_hex(4), "kind": "mining", "name": "Game session",
                               "crew": 1, "started": int(started), "ended": int(end), "costs": [], "income": [],
                               "count_spend": True, "note": "", "from_session": started})
        self._save_settings()
        return self.ind_ops()


def FleetMixin_active(st):
    """A consumable (active) mining module: it has charges, a duration or uses (as api_fleet's _rec_active)."""
    return any(re.search(r"uses|charges|duration", k) for k in st or {})
