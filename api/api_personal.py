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

P_KINDS = ("inventory", "blueprints", "goals")
P_TOMBSTONE = 60 * 86400
INV_KINDS = ("commodity", "component", "weapons", "attachments", "armor", "gadgets", "clothing", "consumables",
             "utility", "vehicle", "other")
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
                p["sync_error"] = {"not_found": "The Quantum server doesn't keep this yet, so it's on this PC only for now.",
                                   "http_404": "The Quantum server doesn't keep this yet, so it's on this PC only for now.",
                                   "signed_out": "You were signed out of your Quantum account."}.get(r.get("status")) \
                    or r.get("message") or "Couldn't reach the Quantum server. It'll try again with your next change."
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
    def inv_list(self):
        """{ok, items, sync, ver}: what you own, newest first."""
        self._p_maybe_sync("inventory")
        return {"ok": True, "items": [dict(x) for x in self._p_live("inventory")], "sync": self._p_state("inventory"),
                "ver": getattr(self, "_p_ver", 0)}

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
        have = next((x for x in items if not x.get("deleted") and _key(x.get("name")) == _key(name)
                     and (x.get("kind") or "other") == kind and _key(x.get("location")) == _key(loc)), None)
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

    def inv_set(self, item_id, qty=None, location=None, note=None):
        """Change a line: how many, where it is, the note. qty 0 removes it."""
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
                              note=f"Trade run → {r.get('to_place') or '?'}", source="trade")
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
        inv = {}
        for x in self._p_live("inventory"):
            inv[_key(x.get("name"))] = inv.get(_key(x.get("name")), 0) + (x.get("qty") or 0)
        out = []
        for g in self._p_live("goals"):
            g = json.loads(json.dumps(g))
            tot = got = 0
            for n in g.get("needs") or []:
                # aUEC and counts ("10 bounty contracts") are ticked by hand; items count your inventory too
                n["inv"] = 0 if n.get("kind") in ("auec", "count") else inv.get(_key(n["name"]), 0)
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
