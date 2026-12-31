"""Api, part of: Notifications: the list behind the bell, and the Windows notifications.

A mixin of app.py's Api (class Api(... NoticesMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py.

Anything worth telling you goes through _tell(): it's kept in the list (the last NOTICES_MAX, in settings.json) and
shown as a Windows notification when that kind is switched on (Settings > Notifications). The page shows its own notes
as before, so the newer kinds only go to Windows while Quantum isn't the window you're in. A few things are watched for
here: refinery orders that finish, and shop prices of what's on your wish list."""
from qbase import *  # noqa: F401,F403

NOTICES_MAX = 100
# kind -> what its switch says
NOTICE_KINDS = {
    "messages": "Messages", "friends": "Friend requests", "trades": "Market requests and trade updates",
    "listings": "Your listings running out, and finished trades", "market": "Players selling something you want",
    "prices": "Price alerts", "wish": "Wish list price drops", "routes": "Planned Routes whose prices changed",
    "dispatch": "Service requests and dispatch updates", "refinery": "Refinery orders that are ready", "calendar": "Calendar reminders"}
NOTICE_FROM_PAGE = ("routes",)         # the page finds these itself and passes them on (notice_add)
WISH_DROP = 0.05                       # a shop price has to fall this much to be told
WISH_EVERY = 1800                      # s between looks at the wish list's shop prices


class NoticesMixin:
    _notice_lock = threading.Lock()

    def _notices(self):
        n = self._settings.setdefault("notices", {})
        if not isinstance(n.get("items"), list):
            n["items"] = []
        n.setdefault("off", [])
        return n

    def _page_view(self):
        """What the page is showing while Quantum is the window you're in: a chat's id, or True. None when it isn't."""
        v, until = getattr(self, "_page_at", None) or (None, 0)
        return v if v and time.time() < until else None

    def _tell(self, kind, title, text, go=None, key=None, quiet_here=False, note=None):
        """Keep one in the list, and show it in Windows. go: what a click opens (notices.js ntGo). key: an unread one with
        the same key is replaced and counted, instead of a line each. quiet_here: no Windows notification while you're
        in Quantum. note: what the list says, when that's less than the notification (a message's words aren't kept)."""
        n = self._notices()
        with self._notice_lock:
            old = next((x for x in n["items"] if key and x.get("key") == key and x["id"] > (n.get("seen") or 0)), None)
            if old:
                n["items"].remove(old)
            n["last"] = (n.get("last") or 0) + 1
            n["items"].insert(0, {k: v for k, v in {
                "id": n["last"], "at": int(time.time()), "kind": kind, "text": str(note or text)[:300], "go": go, "key": key,
                "n": (old.get("n") or 1) + 1 if old else None}.items() if v is not None})
            del n["items"][NOTICES_MAX:]
        self._save_settings()
        show = getattr(self, "_notify", None)
        if not show or kind in n["off"] or (quiet_here and self._page_view()):
            return
        try:
            show(str(title)[:60], str(text)[:250])
        except Exception as e:
            print("notification:", e, flush=True)

    # ---------------------------------------------------------------- for the page
    def _notices_live(self):
        n = self._notices()
        return {"unread": sum(1 for x in n["items"] if x["id"] > (n.get("seen") or 0)), "last": n.get("last") or 0,
                "len": len(n["items"])}

    def notices_get(self):
        """The bell's list: {ok, items: [{id, at, kind, text, go, n, new}], kinds: [{key, label, on}]}"""
        n = self._notices()
        return {"ok": True, "items": [dict(x, new=x["id"] > (n.get("seen") or 0)) for x in n["items"]],
                "kinds": [{"key": k, "label": v, "on": k not in n["off"]} for k, v in NOTICE_KINDS.items()]}

    def notices_seen(self):
        n = self._notices()
        if (n.get("seen") or 0) != (n.get("last") or 0):
            n["seen"] = n.get("last") or 0
            self._save_settings()
        return {"ok": True}

    def notices_clear(self, key=None):
        """Empty the list, or drop the one with this key (a chat you've opened)."""
        n = self._notices()
        with self._notice_lock:
            left = [x for x in n["items"] if x.get("key") != key] if key else []
            changed, n["items"] = len(left) != len(n["items"]), left
        if changed:
            self._save_settings()
        return {"ok": True}

    def notices_set(self, kind, on):
        """Settings > Notifications: Windows notifications for this kind on or off. The list keeps them either way."""
        if kind not in NOTICE_KINDS:
            return {"ok": False, "error": "Unknown kind"}
        n = self._notices()
        n["off"] = [k for k in n["off"] if k != kind] + ([] if on else [kind])
        self._save_settings()
        return {"ok": True}

    def notices_muted(self, ids):
        """The people whose messages you've muted (the page keeps that list)."""
        ids = [str(i)[:40] for i in ids if i][:500] if isinstance(ids, list) else []
        if ids != (self._notices().get("muted") or []):
            self._notices()["muted"] = ids
            self._save_settings()
        return {"ok": True}

    def notice_add(self, kind, text, go=None):
        """One the page found (a planned route's prices)."""
        if kind in NOTICE_FROM_PAGE and text:
            self._tell(kind, "Quantum", str(text), go if isinstance(go, dict) else None, quiet_here=True)
        return {"ok": True}

    # ---------------------------------------------------------------- messages and friend requests (api_social.py)
    def _tell_message(self, m, name, body):
        """A chat message just came in. The Market writes to you as whoever did it ("[Marketplace] I'd like to buy...")."""
        who = m.get("sender")
        if who in (self._notices().get("muted") or []) or self._page_view() == who:
            return
        if body.startswith("[Marketplace]"):
            text = f"{name}: {body[13:].strip()}"
            return self._tell("trades", "Quantum Market", text, {"tab": "pm-mine", "filter": "todo"}, quiet_here=True)
        self._tell("messages", name, body or m.get("summary") or "Sent you a message", {"chat": who}, key=f"chat:{who}",
                   quiet_here=True, note=f"Message from {name}")

    # ---------------------------------------------------------------- what's watched for here
    def _notice_start(self):
        threading.Thread(target=self._notice_loop, daemon=True, name="notices").start()

    def _notice_loop(self):
        time.sleep(25)                                   # let start-up settle
        wish_at = 0
        while True:
            try:
                self._notice_refinery()
            except Exception as e:
                print("refinery notification:", e, flush=True)
            if time.time() - wish_at > WISH_EVERY:
                wish_at = time.time()
                try:
                    self._notice_wish()
                except Exception as e:
                    print("wish list prices:", e, flush=True)
            time.sleep(15)

    def _notice_refinery(self):
        now, n = time.time(), self._notices()
        ready = [o for o in self._p_live("refinery") if o.get("status") != "collected" and o.get("ready_at") and o["ready_at"] <= now]
        told = n.get("ref_told")
        if told is None:                                 # the first time: what's been waiting already isn't news
            n["ref_told"] = [o["id"] for o in ready]
            self._save_settings()
            return
        new = [o for o in ready if o["id"] not in told]
        if not new:
            return
        n["ref_told"] = (told + [o["id"] for o in new])[-300:]
        for o in new:
            ores = ", ".join(str(r.get("name")) for r in o.get("ores") or [] if r.get("name"))
            self._tell("refinery", "Refinery order ready", f"Your order at {o.get('location') or 'the refinery'} is ready to collect"
                       + (f" ({ores})" if ores else ""), {"tab": "refinery"}, quiet_here=True)

    def _wish_price_seen(self, wid, price):
        """Keep a wish list item's first shop price (and when), to show how it's moved since. -> its record"""
        P = self._wish().setdefault("prices", {})
        r = P.get(wid)
        if not r:
            r = P[wid] = {"first": price, "at": int(time.time()), "last": price}
        return r

    def _notice_wish(self):
        """Tell about anything on your wish list that got cheaper in the shops since the last look."""
        live = {x["id"]: x for x in self._wish_live()}
        P = self._wish().setdefault("prices", {})
        for k in [k for k in P if k not in live]:
            P.pop(k)
        cache, down = {}, []
        for x in live.values():
            if x.get("kind") == "other":
                continue
            try:
                got = [s["price"] for s in self._wish_spots(x, cache) if s.get("price")]
            except Exception:
                got = []
            if not got:
                continue
            price, r = min(got), self._wish_price_seen(x["id"], min(got))
            if price <= r["last"] * (1 - WISH_DROP):
                down.append((x, r["last"], price))
            r["last"] = price
        self._save_settings()
        for x, was, price in down[:5]:
            self._tell("wish", "Wish list", f"{x['name']} dropped {round((was - price) / was * 100)}% to {price:,.0f} aUEC",
                       {"tab": "wishlist"}, quiet_here=True)
