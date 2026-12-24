"""Api, part of: your own things (Inventory in the rail): personal inventory, which blueprints you have, personal goals,
and Wikelo's orders.

A mixin of app.py's Api (class Api(... PersonalMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py.

Three lists live in settings.json ("personal") and, while you're signed in to your Quantum account, with the account too
(server: personal.py), so they're the same on every PC. Every entry carries the time it last changed (ms); a sync sends
the whole list and the server keeps the newer change of each entry, like the wish list.

  inventory   what you own: items, gear, consumables, commodities and ships (with where they are). The Cart's
              "bought" ticks add to it, and so does Mark purchased on a trade run (sold takes it off again).
              Lines move to and from the org's stores (Org › Bank & Stores) in one step on the server.
  blueprints  the blueprints you have (Blueprints › "I have this"). Known-from-the-start ones count by themselves.
  goals       what you're gathering for: one of Wikelo's orders (its list of items) or your own list. Progress counts
              your inventory, plus what you tick off by hand.

Wikelo's orders come from the Quantum server, which reads the Star Citizen Wiki (starcitizen.tools/Wikelo) on a timer;
the last copy is kept in uex_cache/wikelo.json for when the server can't be reached."""
from qbase import *  # noqa: F401,F403

P_KINDS = ("inventory", "blueprints", "goals", "refinery", "rep", "craftq",   # craftq: Industry › Craft Planner (api_industry.py)
           "drops")   # Twitch drop rewards ticked as claimed (api_patchhub.py)
# SCU and its parts: lines kept in one go toward a goal kept in another (26 pcs never count as SCU)
SCU_PER = {"scu": 1.0, "cscu": 0.01, "µscu": 0.000001, "uscu": 0.000001}
# The refining methods a refinery terminal offers
REFINE_METHODS = ("Cormack Method", "Dinyx Solventation", "Electrostarolysis", "Ferron Exchange", "Gaskin Process",
                  "Kazen Winnowing", "Pyrometric Chromalysis", "Thermonatic Deposition", "XCR Reaction")
P_TOMBSTONE = 60 * 86400
INV_KINDS = ("commodity", "component", "weapons", "attachments", "armor", "gadgets", "clothing", "consumables",
             "utility", "vehicle", "other")
# a Market listing's category -> inventory kind, for a listing that wasn't linked to an item
PM_CAT_KIND = {"Armor": "armor", "Clothing": "clothing", "Commodities and cargo": "commodity", "Food and drink": "consumables",
               "Gadgets and tools": "gadgets", "Medical": "consumables", "Ship components": "component",
               "Vehicle weapons": "component", "Weapons": "weapons"}
# the Cart's kinds (shopping.py / wish list) -> inventory kinds (the same as the org's stores)
CART_TO_INV = {"component": "component", "weapon": "weapons", "armor": "armor", "gadget": "gadgets", "clothing": "clothing",
               "consumable": "consumables", "utility": "utility", "attachment": "attachments", "ship": "vehicle"}
WIKELO_FILE = HERE / "uex_cache" / "wikelo.json"
WIKELO_KEEP = 6 * 3600          # s: ask the server again after this


def p_merge(a, b, now=None):
    """Two lists put together: per id the newer change wins (a removed marker included); old markers dropped.
    The same rule as the server's (personal.py)."""
    now = now or time.time()
    out = {}
    for x in list(a or []) + list(b or []):
        if not isinstance(x, dict) or not x.get("id"):
            continue
        have = out.get(x["id"])
        u, hu = x.get("updated") or 0, (have or {}).get("updated") or 0
        if have is None or u > hu or (u == hu and x.get("deleted") and not have.get("deleted")):
            out[x["id"]] = x
    keep = [x for x in out.values() if not (x.get("deleted") and (x.get("updated") or 0) / 1000 < now - P_TOMBSTONE)]
    keep.sort(key=lambda x: -(x.get("added") or x.get("updated") or 0))
    return keep


def _ms():
    return int(time.time() * 1000)


def _num(v, lo=0, hi=10 ** 7):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return round(v, 2) if lo <= v <= hi else None


def _key(name):
    return re.sub(r"\s+", " ", str(name or "")).strip().lower()


def _ore_key(name):
    """'Quantanium (Raw)' / 'Quantainium (Ore)' -> 'quantanium': an ore and the goal to mine it match either way."""
    k = _key(re.sub(r"\s*\((?:ore|raw|refined|gem)\)\s*$", "", str(name or ""), flags=re.I))
    return {"quantainium": "quantanium"}.get(k, k)


def _in_unit(qty, have_unit, want_unit):
    """qty kept in have_unit, in want_unit: SCU, cSCU and µSCU convert; pieces (or no unit) only count as pieces.
    None when they don't mix."""
    a, b = SCU_PER.get(str(have_unit or "").lower()), SCU_PER.get(str(want_unit or "").lower())
    if a is not None and b is not None:
        return (qty or 0) * a / b
    if a is None and b is None:
        return qty or 0
    return None


class PersonalMixin:
    P_SYNC_WAIT = 3             # s after the last change before a list is sent
    P_SYNC_EVERY = 90           # s: opening a page asks the account for other PCs' changes at most this often

    # ---------------------------------------------------------------- the lists, here and with the account
    def _p(self, kind):
        root = self._settings.setdefault("personal", {})
        p = root.setdefault(kind, {})
        if not isinstance(p.get("items"), list):
            p["items"] = []
        return p

    def _p_live(self, kind):
        return [x for x in self._p(kind)["items"] if not x.get("deleted")]

    def _p_changed(self, kind):
        self._p_ver = getattr(self, "_p_ver", 0) + 1
        self._save_settings()
        if not self._account_token():
            return
        timers = self.__dict__.setdefault("_p_timers", {})
        t = timers.get(kind)
        if t:
            t.cancel()
        timers[kind] = threading.Timer(self.P_SYNC_WAIT, self._p_sync, args=(kind,))
        timers[kind].daemon = True
        timers[kind].start()

    def _p_maybe_sync(self, kind):
        p = self._p(kind)
        busy = self.__dict__.setdefault("_p_busy", set())
        if self._account_token() and time.time() - (p.get("synced_at") or 0) > self.P_SYNC_EVERY and kind not in busy:
            threading.Thread(target=self._p_sync, args=(kind,), daemon=True).start()

    def _p_sync(self, kind):
        tok = self._account_token()
        if not tok or not getattr(self, "_community", None):
            return False
        locks = self.__dict__.setdefault("_p_locks", {})
        lock = locks.setdefault(kind, threading.Lock())
        if not lock.acquire(blocking=False):
            return False
        busy = self.__dict__.setdefault("_p_busy", set())
        busy.add(kind)
        try:
            sent = json.loads(json.dumps(self._p(kind)["items"]))
            r = self._community.personal(tok, "sync", {"kind": kind, "items": sent})
            p = self._p(kind)
            if r.get("status") == "ok" and isinstance(r.get("items"), list):
                p["items"] = p_merge(r["items"], p["items"])     # what changed here meanwhile is kept too
                p["synced_at"] = int(time.time())
                p.pop("sync_error", None)
                self._p_ver = getattr(self, "_p_ver", 0) + 1
                ok = True
            else:
                st = str(r.get("status") or "")
                down = st in ("unreachable", "off") or st.startswith("http_5")
                # Only "couldn't reach" when the server really didn't answer. A server that answers but doesn't know
                # this list yet (a new kind like craftq, before personal.py lists it) keeps it on this PC.
                p["sync_error"] = ("You were signed out of your Quantum account." if st == "signed_out"
                                   else "Couldn't reach the Quantum server. It'll try again with your next change." if down
                                   else r.get("message") if st not in ("not_found", "http_404", "bad_request", "http_400", "invalid",
                                                                        "unknown_kind", "ok") and r.get("message")
                                   else "The Quantum server doesn't keep this yet, so it's on this PC only for now.")
                ok = False
            self._save_settings()
            return ok
        except Exception as e:
            print(f"personal sync ({kind}):", e, flush=True)
            return False
        finally:
            busy.discard(kind)
            lock.release()

    def _p_state(self, kind):
        p = self._p(kind)
        signed = bool(self._account_token())
        return {"signed_in": signed, "at": p.get("synced_at"), "error": p.get("sync_error") if signed else None,
                "busy": kind in self.__dict__.get("_p_busy", set())}

    def personal_sync_now(self):
        """Send and fetch all three now (they also sync by themselves on every change)."""
        for k in P_KINDS:
            self._p_sync(k)
        return {"ok": True, "ver": getattr(self, "_p_ver", 0)}

    # ---------------------------------------------------------------- inventory
    def _inv_fleet_sync(self):
        """The ships in My Fleet are things you own: each is a line in your inventory (source "fleet", its id made from
        the fleet ship's, so it's found again on every PC). A ship taken out of My Fleet comes off; one you took out of
        your inventory yourself stays out. A ship you'd already put in your inventory by hand isn't added twice."""
        fleet = [f for f in (self._settings.get("fleet") or []) if isinstance(f, dict) and f.get("uid")]
        items = self._p("inventory")["items"]
        by_id = {x.get("id"): x for x in items}
        fid = lambda uid: "fl" + re.sub(r"[^A-Za-z0-9]", "", str(uid))[:22]
        want = {fid(f["uid"]): f for f in fleet}
        changed, now = False, _ms()
        try:
            rows = self._vehicle_rows() if hasattr(self, "_vehicle_rows") else {}
        except Exception:
            rows = {}
        prices = self._fleet_ship_prices()
        manual = {}
        for x in items:
            if not x.get("deleted") and x.get("kind") == "vehicle" and x.get("source") != "fleet":
                manual[_key(x.get("name"))] = manual.get(_key(x.get("name")), 0) + (x.get("qty") or 0)
        for iid, f in want.items():
            if iid in by_id:                                  # there already, or you removed it: left as it is
                continue
            v = rows.get(f.get("vehicle_id"), {}) if isinstance(rows, dict) else {}
            name = str(v.get("name_full") or f.get("name") or "").strip()[:100]
            if not name:
                continue
            if manual.get(_key(name), 0) >= 1:                # you'd already listed this ship yourself
                manual[_key(name)] -= 1
                continue
            photo = v.get("url_photo") if str(v.get("url_photo") or "").startswith("https://") else None
            items.insert(0, {k: val for k, val in {"id": iid, "kind": "vehicle", "name": name, "qty": 1,
                                                   "ref": str(f.get("vehicle_id")) if f.get("vehicle_id") is not None else None,
                                                   "pic": "u:" + photo if photo else None, "source": "fleet",
                                                   "value_each": prices.get(f.get("vehicle_id")),
                                                   "added": int(time.time()), "updated": now}.items() if val is not None})
            changed = True
        # what each fleet ship costs in game (aUEC, the cheapest shop UEX lists): kept current on its line
        vid = {fid(f["uid"]): f.get("vehicle_id") for f in fleet}
        for x in items:
            if x.get("source") == "fleet" and not x.get("deleted") and x.get("id") in vid:
                pr = prices.get(vid[x["id"]])
                if pr and x.get("value_each") != pr:
                    x["value_each"], x["updated"] = pr, now
                    changed = True
        for x in items:                                       # out of My Fleet: out of your inventory
            if x.get("source") == "fleet" and not x.get("deleted") and str(x.get("id", "")).startswith("fl") and x["id"] not in want:
                iid = x["id"]
                x.clear()
                x.update({"id": iid, "deleted": True, "updated": now})
                changed = True
        if changed:
            self._p_changed("inventory")
        return changed

    def _fleet_ship_prices(self):
        """{vehicle id: lowest aUEC price in game shops} from UEX's saved prices (no wait on the network). When nothing's
        saved yet, they're fetched in the background once, for the next time Inventory is opened."""
        uex_ = getattr(self, "_uex", None)
        if not uex_:
            return {}
        try:
            rows = uex_.get("vehicles_purchases_prices_all", offline=True)[0] or []
        except Exception:
            rows = []
        if not rows and not getattr(self, "_fleet_price_fetch", False):
            self._fleet_price_fetch = True

            def fetch():
                try:
                    uex_.get("vehicles_purchases_prices_all")
                    if self._inv_fleet_sync():
                        self._p_ver = getattr(self, "_p_ver", 0) + 1
                except Exception as e:
                    print("fleet ship prices:", e, flush=True)
            threading.Thread(target=fetch, daemon=True).start()
        out = {}
        for r in rows:
            try:
                v, p = r.get("id_vehicle"), int(float(r.get("price_buy") or 0))
            except (TypeError, ValueError):
                continue
            if v is not None and p > 0 and (v not in out or p < out[v]):
                out[v] = p
        return out

    def inv_list(self):
        """{ok, items, sync, ver}: what you own, newest first. Your My Fleet ships are put in first (_inv_fleet_sync)."""
        try:
            self._inv_fleet_sync()
        except Exception as e:
            print("inventory from fleet:", e, flush=True)
        self._p_maybe_sync("inventory")
        return {"ok": True, "items": [dict(x) for x in self._p_live("inventory")], "sync": self._p_state("inventory"),
                "ver": getattr(self, "_p_ver", 0)}

    def _inv_own(self, e):
        """How many of a Cart entry you own already, leaving out what buying it from the Cart put there. -> (n, places)"""
        kind, name = CART_TO_INV.get(e.get("kind")), _key(e.get("name"))
        ref = str(e.get("uuid") or e.get("uex_id") or "")
        L = [x for x in self._p_live("inventory") if (x.get("kind") or "other") == kind and not _in_unit(1, x.get("unit"), "SCU")
             and (_key(x.get("name")) == name or (ref and str(x.get("ref") or "") == ref))]
        n = sum(x.get("qty") or 0 for x in L) - int(e.get("inv") or 0)
        return max(0, int(n)), sorted({x["location"] for x in L if x.get("location")})

    def _inv_put(self, kind, name, qty, unit=None, location=None, ref=None, pic=None, value_each=None, note=None,
                 source=None, uex_id=None, quiet=False):
        """Add qty to your line of this item at this place (made if there isn't one). -> the line"""
        name = str(name or "").strip()[:100]
        qty = _num(qty)
        if not name or not qty:
            return None
        kind = kind if kind in INV_KINDS else "other"
        loc = (str(location or "").strip()[:80]) or None
        items = self._p("inventory")["items"]
        unit = (str(unit).strip()[:10] or None) if unit else None
        # one line per item, place and unit: 26 Degnous Root counted as pieces don't add onto a line kept in SCU
        # (a line with no unit yet takes on the first one given)
        have = next((x for x in items if not x.get("deleted") and _key(x.get("name")) == _key(name)
                     and (x.get("kind") or "other") == kind and _key(x.get("location")) == _key(loc)
                     and (not unit or not x.get("unit") or x.get("unit") == unit)), None)
        if have:
            have["qty"] = round((have.get("qty") or 0) + qty, 2)
            for k, v in (("ref", ref), ("pic", pic), ("unit", unit), ("value_each", value_each), ("uex_id", uex_id)):
                if v is not None and not have.get(k):
                    have[k] = v
            have["updated"] = _ms()
            x = have
        else:
            x = {k: v for k, v in {"id": "i" + secrets.token_hex(5), "kind": kind, "name": name, "ref": ref, "pic": pic, "unit": unit,
                                    "qty": qty, "location": loc, "note": (str(note).strip()[:200] or None) if note else None,
                                    "value_each": int(value_each) if isinstance(value_each, (int, float)) else None,
                                    "source": source, "uex_id": uex_id, "added": int(time.time()), "updated": _ms()}.items()
                 if v is not None}
            items.insert(0, x)
        if not quiet:
            self._p_changed("inventory")
        return x

    def _inv_take(self, name, kind, qty, source=None, quiet=False):
        """Take qty of this item off your inventory (any place; lines from `source` first). -> how many came off"""
        qty = _num(qty) or 0
        items = self._p("inventory")["items"]
        lines = [x for x in items if not x.get("deleted") and _key(x.get("name")) == _key(name) and (x.get("kind") or "other") == kind]
        lines.sort(key=lambda x: x.get("source") != source)
        took, now = 0, _ms()
        for x in lines:
            if took >= qty:
                break
            n = min(x.get("qty") or 0, qty - took)
            took += n
            x["qty"] = round((x.get("qty") or 0) - n, 2)
            x["updated"] = now
            if x["qty"] <= 0:                             # used up: a removed marker, so other PCs follow
                iid = x.get("id")
                x.clear()
                x.update({"id": iid, "deleted": True, "updated": now})
        if took and not quiet:
            self._p_changed("inventory")
        return took

    # ---- finished Market trades
    def _inv_from_market(self, r):
        """Finished Market trades (from a social check-in: server market.market_done): what you sold comes off your
        inventory, what you bought goes in, once each. Trades that finished before this PC knew about this are left
        alone. A removed marker per trade goes with the inventory, so your other PCs don't do it again.
        -> notes for the page"""
        L = [t for t in r.get("market_done") or [] if isinstance(t, dict) and t.get("id")]
        since = self._settings.get("market_inv_since")
        if since is None:
            since = self._settings["market_inv_since"] = int(time.time())
            self._save_settings()
        done = self._settings.setdefault("market_inv_done", [])
        L = [t for t in L if (t.get("at") or 0) >= since and t["id"] not in done]
        if not L:
            return []
        self._p_sync("inventory")                         # another PC of yours may have done it already
        out = []
        for t in L:
            done.append(t["id"])
            sold = t.get("role") == "seller"
            mark = f"{'ms' if sold else 'mb'}{t['id']}"
            items = self._p("inventory")["items"]
            if any(x.get("id") == mark for x in items):
                continue
            it = t.get("item") if isinstance(t.get("item"), dict) else {}
            name = str(it.get("name") or t.get("title") or "").strip()
            kind = it.get("kind") or PM_CAT_KIND.get(t.get("category"), "other")
            unit, qty = it.get("unit"), (_num(t.get("qty")) or 1) * (it.get("per") or 1)
            if sold:
                n = self._inv_sold(name, kind if it else None, qty, unit)
            else:
                had = {x.get("id") for x in items}
                pic = ("g:" + name) if it.get("tab") else ("w:" + name) if it and kind in ("commodity", "component") else None
                x = self._inv_put(kind, name, qty, unit=unit, ref=it.get("uuid"), pic=pic, source="market", quiet=True)
                n = qty if x else 0
                if x and x["id"] not in had:
                    x["id"] = f"mi{t['id']}"              # the same line on every PC, should two do this at once
            self._p("inventory")["items"].append({"id": mark, "deleted": True, "updated": _ms()})
            if n:
                out.append({"inv": True, "title": name, "sold": sold, "n": n})
                self._tell("listings", "Trade finished", f"You sold {name}, so it came off your inventory" if sold
                           else f"{name} is in your inventory now", {"tab": "inventory"}, quiet_here=True)
        del done[:-300]
        self._p_changed("inventory")
        return out

    def _inv_sold(self, name, kind, qty, unit=None):
        """Take what you sold off your lines of it (kind None: any but ships, for a listing that wasn't linked to an
        item, where only the very same name counts). -> how many came off, in unit"""
        took, now = 0, _ms()
        for x in self._p("inventory")["items"]:
            if x.get("deleted") or _key(x.get("name")) != _key(name) or x.get("source") == "fleet" \
                    or (x.get("kind") or "other") == "vehicle" or (kind and (x.get("kind") or "other") != kind):
                continue
            have = _in_unit(x.get("qty") or 0, x.get("unit"), unit)
            if not have:                                  # counted in something else
                continue
            n = min(have, qty - took)
            took += n
            left = round((x.get("qty") or 0) * (1 - n / have), 2)
            if left <= 0:
                iid = x.get("id")
                x.clear()
                x.update({"id": iid, "deleted": True, "updated": now})
            else:
                x["qty"], x["updated"] = left, now
            if took >= qty:
                break
        return round(took, 2)

    def inv_add(self, item):
        """Add something you own: {kind, name, qty, unit, location, ref, pic, value_each, note}. -> {ok, item}"""
        if not isinstance(item, dict) or not str(item.get("name") or "").strip():
            return {"ok": False, "error": "Say what it is"}
        q = _num(item.get("qty") if item.get("qty") not in (None, "") else 1)
        if not q:
            return {"ok": False, "error": "How many?"}
        x = self._inv_put(item.get("kind"), item["name"], q, item.get("unit"), item.get("location"), item.get("ref"),
                          item.get("pic") if re.match(r"^(g:|w:|u:https://)", str(item.get("pic") or "")) else None,
                          item.get("value_each") if isinstance(item.get("value_each"), (int, float)) else None,
                          item.get("note"), item.get("source") or "manual")
        return {"ok": True, "item": x}

    def inv_set(self, item_id, qty=None, location=None, note=None, unit=None):
        """Change a line: how many, where it is, the note, what it's counted in (SCU, cSCU, µSCU, pcs). qty 0 removes it."""
        items = self._p("inventory")["items"]
        x = next((x for x in items if x.get("id") == item_id and not x.get("deleted")), None)
        if not x:
            return {"ok": False, "error": "That isn't in your inventory any more"}
        if qty is not None:
            q = _num(qty)
            if q is None:
                return {"ok": False, "error": "How many?"}
            if q <= 0:
                return self.inv_remove(item_id)
            x["qty"] = q
        if location is not None:
            x["location"] = str(location).strip()[:80] or None
        if note is not None:
            x["note"] = str(note).strip()[:200] or None
        if unit is not None:
            x["unit"] = str(unit).strip()[:10] or None
        x["updated"] = _ms()
        self._p_changed("inventory")
        return {"ok": True, "item": x}

    def inv_remove(self, item_id):
        items = self._p("inventory")["items"]
        for i, x in enumerate(items):
            if x.get("id") == item_id and not x.get("deleted"):
                items[i] = {"id": x["id"], "deleted": True, "updated": _ms()}
                self._p_changed("inventory")
                return {"ok": True}
        return {"ok": False, "error": "That isn't in your inventory any more"}

    def _p_bank_call(self, path, body):
        tok = self._account_token()
        if not tok:
            return {"ok": False, "error": "Sign in to your Quantum account first"}
        self._p_sync("inventory")                       # the server works on its copy: send this PC's changes first
        r = self._community.personal(tok, path, body)
        if r.get("status") == "ok":
            p = self._p("inventory")
            p["items"] = p_merge(r.get("inventory") or [], p["items"])
            p["synced_at"] = int(time.time())
            self._p_ver = getattr(self, "_p_ver", 0) + 1
            self._save_settings()
            if hasattr(self, "_social_tick"):
                threading.Thread(target=self._social_tick, daemon=True).start()
            bank = r.get("bank") or {}
            return {"ok": True, "moved": r.get("moved"), "bank": {**bank, "ok": True}, "items": self._p_live("inventory")}
        err = {"signed_out": "Sign in to your Quantum account first.", "unreachable": "Couldn't reach the Quantum server. Try again in a moment.",
               "not_found": "That isn't there any more.", "http_404": "The Quantum server can't move items yet.",
               "forbidden": "Your rank can't do that."}
        return {"ok": False, "error": r.get("message") or err.get(r.get("status"), "Something went wrong. Try again.")}

    def inv_to_org(self, item_id, org, qty=None, location=None, goal=None):
        """Move some of a line into the org's stores (you hold it for the org from then on)."""
        return self._p_bank_call("inventory/to-org", {"id": item_id, "org": org, "qty": qty, "location": location, "goal": goal})

    def inv_from_org(self, org, store_item, qty=None):
        """Take an org store line (one you hold, or any if your rank manages the stores) into your inventory."""
        return self._p_bank_call("inventory/from-org", {"org": org, "item": store_item, "qty": qty})

    # ---- what you buy goes in by itself
    def _inv_from_cart(self, e, before=0):
        """A Cart line's bought count changed: the inventory follows it (e["inv"]: how many it already put in; a line
        from before this existed counts what it had bought as already in, so nothing old is added twice)."""
        try:
            if "inv" not in e:
                e["inv"] = int(before or 0)
            kind = CART_TO_INV.get(e.get("kind"), "other")
            have, want = int(e.get("inv") or 0), int(e.get("bought") or 0)
            if want == have:
                return
            if want > have:
                pic = ("g:" + e["name"]) if kind in ("weapons", "attachments", "armor", "gadgets", "clothing", "consumables", "utility") \
                    else ("w:" + e["name"]) if kind == "component" else None
                self._inv_put(kind, e["name"], want - have, pic=pic, ref=e.get("uuid") or (str(e["uex_id"]) if e.get("uex_id") else None),
                              source="cart", uex_id=e.get("uex_id") if kind == "vehicle" else None)
                if kind == "vehicle" and e.get("uex_id"):           # ships: in My Fleet too
                    for _ in range(want - have):
                        try:
                            self.fleet_add(e["uex_id"])
                        except Exception:
                            pass
            else:
                self._inv_take(e["name"], kind, have - want, source="cart")
            e["inv"] = want
        except Exception as ex:
            print("inventory from cart:", ex, flush=True)

    def _inv_from_run(self, r, old_stage):
        """A trade run moved: bought (and onwards) means the cargo is yours; sold (or back to planned) takes it off."""
        try:
            units = _num(r.get("units"))
            if not units or not r.get("commodity"):
                return
            own = lambda st: st in ("bought", "loading", "transit", "unloading")
            if own(r.get("stage")) and own(old_stage) and not r.get("inv"):
                return                                    # bought before inventory existed: left as it was
            if own(r.get("stage")) and not r.get("inv"):
                self._inv_put("commodity", r["commodity"], units, unit="SCU", location=r.get("from_place"),
                              pic="w:" + r["commodity"], value_each=int(r["buy_price"]) if r.get("buy_price") else None,
                              note=f"Trade route → {r.get('to_place') or '?'}", source="trade")
                r["inv"] = units
            elif not own(r.get("stage")) and r.get("inv"):
                self._inv_take(r["commodity"], "commodity", r["inv"], source="trade")
                r.pop("inv", None)
        except Exception as ex:
            print("inventory from trade run:", ex, flush=True)

    # ---------------------------------------------------------------- blueprints you have
    def bp_owned(self):
        """{ok, ids: [blueprint id], sync}"""
        self._p_maybe_sync("blueprints")
        return {"ok": True, "ids": [x["id"] for x in self._p_live("blueprints")], "sync": self._p_state("blueprints"),
                "ver": getattr(self, "_p_ver", 0)}

    def bp_set_owned(self, bid, name=None, owned=True):
        """Mark a blueprint as one you have (or not). bid: its uuid, or its name."""
        bid = str(bid or "").strip()[:80]
        if len(bid) < 2:
            return {"ok": False, "error": "Which blueprint?"}
        items = self._p("blueprints")["items"]
        items[:] = [x for x in items if x.get("id") != bid]
        now = _ms()
        items.insert(0, {"id": bid, "name": str(name or "")[:100] or None, "at": int(time.time()), "updated": now} if owned
                     else {"id": bid, "deleted": True, "updated": now})
        if owned and not items[0]["name"]:
            items[0].pop("name")
        self._p_changed("blueprints")
        return {"ok": True, "owned": bool(owned), "count": len(self._p_live("blueprints"))}

    # ---------------------------------------------------------------- personal goals
    def pgoal_list(self):
        """{ok, goals: [goal + have per need (inventory + ticked by hand)], sync}"""
        self._p_maybe_sync("goals")
        lines = self._p_live("inventory")

        def held(n):
            """What your inventory holds toward this target, in the target's own unit: an ore counts under its raw or
            refined name, and cSCU / µSCU lines are turned into SCU (or the reverse). Pieces stay pieces."""
            k, ok, commodity = _key(n["name"]), _ore_key(n["name"]), n.get("kind") == "commodity"
            tot = 0
            for x in lines:
                if _key(x.get("name")) != k and not (commodity and _ore_key(x.get("name")) == ok):
                    continue
                # both say a unit: converted (or left out: pieces toward SCU); one without (older lines): as it is
                v = _in_unit(x.get("qty") or 0, x.get("unit"), n.get("unit")) if (x.get("unit") and n.get("unit")) else (x.get("qty") or 0)
                tot += v or 0
            return round(tot, 2)
        out = []
        for g in self._p_live("goals"):
            g = json.loads(json.dumps(g))
            tot = got = 0
            for n in g.get("needs") or []:
                # aUEC and counts ("10 bounty contracts") are ticked by hand; items count your inventory too
                n["inv"] = 0 if n.get("kind") in ("auec", "count") else held(n)
                n["have"] = min(n["qty"], (n.get("got") or 0) + n["inv"])
                tot += n["qty"]
                got += n["have"]
            g["target"], g["have"] = tot, got
            out.append(g)
        return {"ok": True, "goals": out, "sync": self._p_state("goals"), "ver": getattr(self, "_p_ver", 0)}

    def pgoal_save(self, goal):
        """Create or change a goal: {id?, kind: wikelo|items, title, wikelo, category, needs: [{name, qty, unit}], rewards, image, note}."""
        if not isinstance(goal, dict) or not str(goal.get("title") or "").strip():
            return {"ok": False, "error": "Give the goal a name"}
        needs = []
        for n in (goal.get("needs") or [])[:40]:
            if isinstance(n, dict) and str(n.get("name") or "").strip() and _num(n.get("qty"), 0, 10 ** 12):
                pic = str(n.get("pic") or "")
                needs.append({k: v for k, v in {"name": str(n["name"]).strip()[:100], "qty": _num(n["qty"], 0, 10 ** 12),
                                                "unit": (str(n.get("unit") or "")[:10] or None), "got": _num(n.get("got"), 0, 10 ** 12) or None,
                                                "kind": n.get("kind") if n.get("kind") in INV_KINDS + ("auec", "count") else None,
                                                "pic": pic if re.match(r"^(g:|w:|u:https://)", pic) else None,
                                                "ref": str(n.get("ref") or "")[:80] or None}.items() if v is not None})
        if not needs:
            return {"ok": False, "error": "Add at least one item it needs"}
        items = self._p("goals")["items"]
        old = next((x for x in items if x.get("id") == goal.get("id") and not x.get("deleted")), None)
        g = {k: v for k, v in {
            "id": old["id"] if old else "g" + secrets.token_hex(5), "kind": "wikelo" if goal.get("kind") == "wikelo" else "items",
            "title": str(goal["title"]).strip()[:100], "wikelo": str(goal.get("wikelo") or "")[:60] or None,
            "category": str(goal.get("category") or "")[:40] or None, "needs": needs,
            "rewards": [{"name": str(r.get("name"))[:100], "qty": _num(r.get("qty")) or 1} for r in (goal.get("rewards") or [])[:20]
                        if isinstance(r, dict) and r.get("name")] or None,
            "image": goal.get("image") if str(goal.get("image") or "").startswith("https://") else None,
            "status": (old or {}).get("status") or "active", "note": str(goal.get("note") or "")[:300] or None, "pin": (old or {}).get("pin"),
            "due": int(goal["due"]) if isinstance(goal.get("due"), (int, float)) and goal["due"] > 0 else None,
            "added": (old or {}).get("added") or int(time.time()), "updated": _ms()}.items() if v is not None}
        items[:] = [x for x in items if x.get("id") != g["id"]]
        items.insert(0, g)
        self._p_changed("goals")
        return {"ok": True, "goal": g}

    def pgoal_set(self, gid, status=None, pin=None, need=None, got=None):
        """Tick progress by hand (need: the item's name, got: how many you have that isn't in your inventory), mark
        it done or active again, or pin it (shown first, and on the org dashboard's Wikelo widget)."""
        g = next((x for x in self._p("goals")["items"] if x.get("id") == gid and not x.get("deleted")), None)
        if not g:
            return {"ok": False, "error": "That goal isn't there any more"}
        if status in ("active", "done"):
            g["status"] = status
        if pin is not None:
            if pin:
                for x in self._p_live("goals"):
                    x.pop("pin", None)
                g["pin"] = True
            else:
                g.pop("pin", None)
        if need is not None:
            n = next((n for n in g.get("needs") or [] if _key(n["name"]) == _key(need)), None)
            if not n:
                return {"ok": False, "error": "The goal doesn't need that"}
            v = _num(got, 0, 10 ** 12)
            if v is None:
                return {"ok": False, "error": "How many?"}
            if v:
                n["got"] = min(v, n["qty"])
            else:
                n.pop("got", None)
        g["updated"] = _ms()
        self._p_changed("goals")
        return {"ok": True}

    def pgoal_delete(self, gid):
        items = self._p("goals")["items"]
        for i, x in enumerate(items):
            if x.get("id") == gid and not x.get("deleted"):
                items[i] = {"id": gid, "deleted": True, "updated": _ms()}
                self._p_changed("goals")
                return {"ok": True}
        return {"ok": False, "error": "That goal isn't there any more"}

    # ---------------------------------------------------------------- refinery orders
    # Ore you've left at a refinery: where, what went in, how long it takes. Quantum counts down and tells you when
    # it's ready (refinery.js), takes you back there (Add to route), and Collect puts what came out in your inventory
    # at that station, where a mining goal counts it. Kept with your Quantum account like the lists above.
    def ref_list(self):
        """{ok, orders, sync, methods}: newest first."""
        self._p_maybe_sync("refinery")
        return {"ok": True, "orders": [dict(x) for x in self._p_live("refinery")], "sync": self._p_state("refinery"),
                "methods": list(REFINE_METHODS), "ver": getattr(self, "_p_ver", 0)}

    def ref_save(self, order):
        """Put in (or change) an order: {id?, location, method, ores: [{name, qty, unit, yield}], minutes, started,
        cost, note, goal}. minutes: how long the terminal said it takes. -> {ok, order}"""
        if not isinstance(order, dict):
            return {"ok": False, "error": "Nothing to save"}
        loc = str(order.get("location") or "").strip()[:80]
        if not loc:
            return {"ok": False, "error": "Which refinery is it at?"}
        ores = []
        for r in (order.get("ores") or [])[:30]:
            if isinstance(r, dict) and str(r.get("name") or "").strip() and _num(r.get("qty"), 0, 10 ** 7):
                y = _num(r.get("yield"), 0, 10 ** 7)
                ores.append({k: v for k, v in {"name": str(r["name"]).strip()[:100], "qty": _num(r["qty"], 0, 10 ** 7),
                                                "unit": (str(r.get("unit") or "SCU")[:10]), "yield": y or None}.items() if v is not None})
        if not ores:
            return {"ok": False, "error": "Add the ore you put in"}
        mins = _num(order.get("minutes"), 0, 60 * 24 * 30)
        items = self._p("refinery")["items"]
        old = next((x for x in items if x.get("id") == order.get("id") and not x.get("deleted")), None)
        started = _num(order.get("started"), 0, 10 ** 11) or (old or {}).get("started") or int(time.time())
        o = {k: v for k, v in {
            "id": old["id"] if old else "r" + secrets.token_hex(5), "location": loc,
            "method": order.get("method") if order.get("method") in REFINE_METHODS else None, "ores": ores,
            "started": int(started), "ready_at": int(started + mins * 60) if mins is not None else (old or {}).get("ready_at"),
            "cost": int(order["cost"]) if isinstance(order.get("cost"), (int, float)) and order["cost"] >= 0 else None,
            "note": str(order.get("note") or "").strip()[:200] or None,
            "goal": str(order.get("goal") or "")[:24] or None,
            "status": (old or {}).get("status") or "processing",
            "added": (old or {}).get("added") or int(time.time()), "updated": _ms()}.items() if v is not None}
        items[:] = [x for x in items if x.get("id") != o["id"]]
        items.insert(0, o)
        self._p_changed("refinery")
        return {"ok": True, "order": o}

    def ref_collect(self, rid, to_inventory=True):
        """You picked it up: the order is marked collected and, with to_inventory, what came out (the refined
        yield, else what went in) goes in your inventory at that refinery. -> {ok, added}"""
        items = self._p("refinery")["items"]
        o = next((x for x in items if x.get("id") == rid and not x.get("deleted")), None)
        if not o:
            return {"ok": False, "error": "That order isn't there any more"}
        added = []
        if to_inventory and o.get("status") != "collected":
            for r in o.get("ores") or []:
                q = r.get("yield") or r.get("qty")
                name = re.sub(r"\s*\((?:ore|raw)\)\s*$", "", r["name"], flags=re.I).strip()   # refined: the plain name
                x = self._inv_put("commodity", name, q, r.get("unit") or "SCU", o.get("location"), pic="w:" + name,
                                  note=None, source="refinery", quiet=True)
                if x:
                    added.append({"name": name, "qty": q, "unit": r.get("unit") or "SCU"})
            if added:
                self._p_changed("inventory")
        o["status"] = "collected"
        o["collected"] = int(time.time())
        o["updated"] = _ms()
        self._p_changed("refinery")
        return {"ok": True, "added": added}

    def ref_reopen(self, rid):
        """Collected by mistake: back to processing (what went in your inventory stays there)."""
        o = next((x for x in self._p("refinery")["items"] if x.get("id") == rid and not x.get("deleted")), None)
        if not o:
            return {"ok": False, "error": "That order isn't there any more"}
        o["status"] = "processing"
        o.pop("collected", None)
        o["updated"] = _ms()
        self._p_changed("refinery")
        return {"ok": True}

    def ref_delete(self, rid):
        items = self._p("refinery")["items"]
        for i, x in enumerate(items):
            if x.get("id") == rid and not x.get("deleted"):
                items[i] = {"id": rid, "deleted": True, "updated": _ms()}
                self._p_changed("refinery")
                return {"ok": True}
        return {"ok": False, "error": "That order isn't there any more"}

    def refinery_places(self):
        """The stations with a refinery (the wiki's amenities), by the map's names where Quantum knows the place."""
        out, seen = [], set()
        locs = getattr(self._db, "locations", {}) or {}
        sq = lambda n: re.sub(r"[^a-z0-9]", "", str(n or "").lower())
        by = {sq(n): n for n in locs}
        for r in getattr(self, "_service_records", None) or []:
            if "Refinery" not in (r.get("amenities") or []):
                continue
            n = r.get("name") or ""
            if re.search(r"(?i)\bwip\b|refinery_\d", n):
                continue
            name = n if n in locs else by.get(sq(n))
            k = name or n
            if k and k not in seen:
                seen.add(k)
                out.append({"name": k, "system": (r.get("system") or "").replace(" System", ""), "on_map": bool(name)})
        out.sort(key=lambda x: (x["system"] != "Stanton", x["system"], x["name"]))
        return {"ok": True, "places": out}

    # ---------------------------------------------------------------- reputation (Missions: Rep Tracker & dossiers)
    # You set your current rank with a faction once (from its ranks on the Star Citizen Wiki, plus how far into that
    # rank you are, if you know); every contract you finish after that adds the reputation the game files give it
    # (contracts_data.json). A failed contract is counted as losing the same amount: an estimate, as the game doesn't
    # log what it took. Abandoned ones change nothing.
    # Kept like the lists above (personal kind "rep"), so it's backed up with your Quantum account and the same on
    # every PC: one entry per faction you track ({kind: "faction"}) and one per contract's effect ({kind: "log"}).
    # Which contracts this PC has already looked at stays on this PC (settings "rep_seen").
    REP_LOG_MAX = 600

    @staticmethod
    def _rep_id(prefix, *parts):
        return prefix + hashlib.sha1("|".join(str(p).lower() for p in parts).encode("utf-8")).hexdigest()[:20]

    def _rep_migrate(self):
        """Rep kept on this PC by the first version (settings "rep"): moved into the synced list once."""
        old = self._settings.get("rep")
        if not isinstance(old, dict):
            return
        items, now = self._p("rep")["items"], _ms()
        have = {x.get("id") for x in items}
        for name, f in (old.get("factions") or {}).items():
            iid = self._rep_id("f", name, "")
            if iid not in have:
                items.append({**{k: v for k, v in f.items() if k in ("ranks", "rank_set", "points", "base", "set_at", "adjust")},
                              "id": iid, "kind": "faction", "faction": name, "added": f.get("set_at") or int(time.time()), "updated": now})
        for x in old.get("log") or []:
            iid = self._rep_id("l", x.get("id"), x.get("faction") or "")
            if iid not in have:
                items.append({**{k: v for k, v in x.items() if k != "id"}, "id": iid, "kind": "log", "added": x.get("at"), "updated": now})
        self._settings["rep_seen"] = list(old.get("seen") or [])
        self._settings.pop("rep", None)
        self._p_changed("rep")

    def _rep_live(self):
        self._rep_migrate()
        live = self._p_live("rep")
        facs = [x for x in live if x.get("kind") == "faction" and x.get("faction")]
        log = sorted((x for x in live if x.get("kind") == "log"), key=lambda x: -(x.get("at") or 0))
        return facs, log

    def _rep_scan(self):
        """Contracts that closed since the last look: what each did to your standing. -> how many were new."""
        tr, files = getattr(self, "_tracker", None), getattr(self, "_files", None)
        if not tr:
            return 0
        self._rep_migrate()
        seen_l = self._settings.setdefault("rep_seen", [])
        seen = set(seen_l)
        with tr.lock:
            closed = [(c.id, c.name, c.code, c.status, c.closed_at or c.updated_at or time.time()) for c in tr.contracts.values()
                      if c.status in ("complete", "failed", "abandoned") and c.id not in seen]
        if not closed:
            return 0
        items, now = self._p("rep")["items"], _ms()
        have = {x.get("id") for x in items}
        for cid, name, code, status, at in closed:
            seen_l.append(cid)
            info = None
            try:
                if files and getattr(files, "contracts", None):
                    _uid, info = files.contracts.find(code, name)
            except Exception:
                info = None
            reps = [x for x in (info or {}).get("rep") or [] if x.get("faction") and x.get("amount")]   # (+ "scope" where known)
            reward = (info or {}).get("reward")
            for x in reps or [{"faction": None, "amount": 0}]:
                iid = self._rep_id("l", cid, x.get("faction") or "")
                if iid in have:
                    continue
                amt = float(x["amount"] or 0)
                delta = amt if status == "complete" else -amt if status == "failed" else 0
                items.append({k: v for k, v in {"id": iid, "kind": "log", "title": str(name or code or "Contract")[:100],
                                                "faction": x.get("faction"), "scope": x.get("scope") or None,
                                                "status": status, "amount": round(delta, 1),
                                                "reward": reward if status == "complete" and isinstance(reward, (int, float)) else None,
                                                "estimated": True if status == "failed" else None, "at": int(at),
                                                "added": int(at), "updated": now}.items() if v is not None})
        # the oldest effects go once there are too many (the server keeps the same number)
        logs = sorted((x for x in items if x.get("kind") == "log" and not x.get("deleted")), key=lambda x: -(x.get("at") or 0))
        for x in logs[self.REP_LOG_MAX:]:
            iid = x["id"]
            x.clear()
            x.update({"id": iid, "deleted": True, "updated": now})
        self._settings["rep_seen"] = seen_l[-3000:]
        self._p_changed("rep")
        return len(closed)

    def _rep_loop(self):
        while True:
            time.sleep(20)
            try:
                self._rep_scan()
            except Exception as e:
                print("rep tracker:", e, flush=True)

    def rep_state(self):
        """{ok, tracked: [{faction, scope, ranks, base, set_at, gained, total}], log, sync}: your standing in each
        faction's reputation track you follow ("Hurston Security · Bounty Hunting") and what your contracts did to it.
        A contract counts toward a track of its faction unless the game files name another track for it."""
        try:
            self._rep_scan()
        except Exception as e:
            print("rep scan:", e, flush=True)
        self._p_maybe_sync("rep")
        facs, log = self._rep_live()
        out = []
        for f in facs:
            k, sc = f["faction"].lower(), (f.get("scope") or "").lower()
            g = sum(x.get("amount") or 0 for x in log if (x.get("faction") or "").lower() == k
                    and (not sc or not x.get("scope") or x["scope"].lower() == sc)
                    and (x.get("at") or 0) >= (f.get("set_at") or 0)) + sum(a.get("amount") or 0 for a in f.get("adjust") or [])
            out.append({**{kk: f.get(kk) for kk in ("faction", "scope", "ranks", "rank_set", "points", "base", "set_at", "adjust")},
                        "gained": round(g, 1), "total": round((f.get("base") or 0) + g, 1)})
        out.sort(key=lambda x: (x["faction"].lower(), (x.get("scope") or "").lower()))
        return {"ok": True, "tracked": out, "sync": self._p_state("rep"),
                "log": [{**x, "id": x["id"]} for x in log[:300]]}

    def _rep_fac(self, faction, scope=None):
        f = next((x for x in self._p_live("rep") if x.get("kind") == "faction" and (x.get("faction") or "").lower()
                  == str(faction or "").lower() and (x.get("scope") or "").lower() == str(scope or "").lower()), None)
        return f

    def rep_set(self, faction, rank_index, ranks, points=0, scope=None):
        """Set your current rank in a faction's track (scope: "Bounty Hunting", "Security"… or none): rank_index into
        ranks ([[name, rep needed]], from the wiki), points = how far into that rank you are. Counting starts again now."""
        faction = str(faction or "").strip()[:80]
        scope = str(scope or "").strip()[:40] or None
        if not faction or not isinstance(ranks, list) or not ranks:
            return {"ok": False, "error": "Pick your rank first"}
        clean = []
        for x in ranks[:30]:
            if isinstance(x, (list, tuple)) and x:
                v = x[1] if len(x) > 1 and isinstance(x[1], (int, float)) and not isinstance(x[1], bool) else None
                clean.append([str(x[0])[:60], v])
        try:
            i = max(0, min(int(rank_index), len(clean) - 1))
        except (TypeError, ValueError):
            return {"ok": False, "error": "Pick your rank first"}
        pts = _num(points, 0, 10 ** 9) or 0
        items, iid = self._p("rep")["items"], self._rep_id("f", faction, scope or "")
        old = self._rep_fac(faction, scope)
        items[:] = [x for x in items if x.get("id") != iid]
        items.insert(0, {k: v for k, v in {"id": iid, "kind": "faction", "faction": (old or {}).get("faction") or faction,
                         "scope": scope, "ranks": clean,
                         "rank_set": i, "points": pts, "base": (clean[i][1] or 0) + pts, "set_at": int(time.time()),
                         "added": (old or {}).get("added") or int(time.time()), "updated": _ms()}.items() if v is not None})
        self._p_changed("rep")
        return self.rep_state()

    def rep_adjust(self, faction, amount, note="", scope=None):
        """A change you add by hand (a mission Quantum didn't see, a correction)."""
        f = self._rep_fac(faction, scope)
        a = _num(amount, -10 ** 9, 10 ** 9)
        if not f or not a:
            return {"ok": False, "error": "How much?"}
        f["adjust"] = (f.get("adjust") or [])[-99:] + [{"amount": a, "note": str(note or "")[:100], "at": int(time.time())}]
        f["updated"] = _ms()
        self._p_changed("rep")
        return self.rep_state()

    def rep_clear(self, faction, scope=None):
        f = self._rep_fac(faction, scope)
        if f:
            iid = f["id"]
            f.clear()
            f.update({"id": iid, "deleted": True, "updated": _ms()})
            self._p_changed("rep")
        return self.rep_state()

    # ---------------------------------------------------------------- Wikelo's orders
    def wikelo_orders(self, refresh=False):
        """{ok, orders, at, source, stale}: from the Quantum server (which reads the wiki), kept on this PC too."""
        have = None
        try:
            have = json.loads(WIKELO_FILE.read_text("utf-8")) if WIKELO_FILE.exists() else None
        except Exception:
            have = None
        fresh = have and time.time() - (have.get("fetched") or 0) < WIKELO_KEEP and have.get("orders")
        if fresh and not refresh:
            return {"ok": True, **have}
        r = {}
        try:
            r = self._community.wikelo() if getattr(self, "_community", None) else {}
        except Exception:
            r = {}
        if r.get("status") == "ok" and r.get("orders"):
            out = {"orders": r["orders"], "at": r.get("at"), "source": r.get("source"), "license": r.get("license"),
                   "fetched": int(time.time())}
            try:
                WIKELO_FILE.parent.mkdir(parents=True, exist_ok=True)
                WIKELO_FILE.write_text(json.dumps(out), "utf-8")
            except Exception:
                pass
            return {"ok": True, **out}
        if have and have.get("orders"):
            return {"ok": True, **have, "stale": True}
        return {"ok": False, "orders": [], "error": r.get("message") or "Couldn't get Wikelo's orders from the Quantum server. Try again in a minute."}
