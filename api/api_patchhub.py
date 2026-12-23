"""Api, part of: Patch Hub (new ships, events, LIVE and PTU patch notes, RSI store, upcoming ships).

A mixin of app.py's Api (class Api(... PatchHubMixin ...)): the methods are the Api's, `self` is the one Api.
Module-level names come from qbase.py.

The Quantum server builds the hub (patchhub.py, the same file) and serves it at /v1/patchhub, so one copy is
fetched from RSI and the wiki for everyone. If the server doesn't answer, or doesn't have it, Quantum builds its
own copy in uex_cache/ the same way, so the page works either way."""
from qbase import *  # noqa: F401,F403
import patchhub
from api.api_personal import _ms

PH_SERVER_TTL = 10 * 60          # ask the server again after 10 minutes (it refreshes on its own schedule)


class PatchHubMixin:
    def _ph_local(self):
        if getattr(self, "_ph_hub", None) is None:
            self._ph_hub = patchhub.Hub(HERE / "uex_cache", events_file=HERE / "patchhub_events.json",
                                        log=lambda *a: print("patchhub:", *a, flush=True))
        return self._ph_hub

    def _ph_from_server(self, force=False):
        """(hub, building): the server's copy (kept PH_SERVER_TTL), or (None, status) while the server is still
        building it ({"progress", "partial"}), or (None, None) when the server is off, down or doesn't have it."""
        got = getattr(self, "_ph_srv", None)
        if got and not force and time.time() - got[0] < PH_SERVER_TTL:
            return got[1], None
        com = getattr(self, "_community", None)
        if not com or not com.url:
            return None, None
        try:
            r = com._req("/v1/patchhub", timeout=12, session=False)
        except Exception:
            return (got[1], None) if got else (None, None)
        if not isinstance(r, dict):
            return None, None
        hub = r.get("hub") if r.get("status") == "ok" else None
        if isinstance(hub, dict) and hub.get("v") == patchhub.VERSION:
            self._ph_srv = (time.time(), hub)
            try:                                          # kept on disk: Vehicles adds its new ships UEX lacks
                f = HERE / "uex_cache" / "patchhub_server.json"
                f.parent.mkdir(parents=True, exist_ok=True)
                f.write_text(json.dumps(hub, ensure_ascii=False), encoding="utf-8")
            except Exception:
                pass
            return hub, None
        if r.get("status") == "building":
            part = r.get("partial")
            return None, {"progress": r.get("progress") or {},
                          "partial": part if isinstance(part, dict) and part.get("v") == patchhub.VERSION else None}
        return (got[1], None) if got else (None, None)

    def patchhub_get(self, refresh=False):
        """{ok, hub, source, seen, game, building, progress}. Never waits for a whole build: while one runs (on the
        server, or here when the server doesn't have the hub) it answers at once with what's in so far, and the
        page asks again a moment later."""
        hub, srv = self._ph_from_server(force=refresh)
        source, progress, building = "server", {}, False
        if hub is None and srv is not None:                 # the server is on it: show its progress
            hub, progress, building = srv["partial"], srv["progress"], True
        elif hub is None:
            source = "local"
            try:
                loc = self._ph_local()
                hub = loc.get(wait=False, force=bool(refresh))   # a saved copy now; a fresh one builds in the background
                stt = loc.status()
                if stt["building"] and hub is None:          # nothing saved yet: show the build as it comes in
                    hub, progress, building = stt["partial"], stt["progress"], True
            except Exception as e:
                watcher_mod.log_error("patch hub")
                return {"ok": False, "error": f"Couldn't load the Patch Hub: {e}"}
        game = {}
        try:
            v, env, running = self._dr_game_build()
            game = {"version": v, "env": env, "running": running}
        except Exception:
            pass
        return {"ok": True, "hub": hub, "source": source, "seen": self._settings.get("patchhub_seen") or [],
                "claimed": self._ph_claims(), "game": game, "building": building, "progress": progress}

    def patchhub_concept(self, skip=None):
        """{ok, ships}: every in-concept ship on the Ship Matrix, newest first, for the Patch Hub's "+ N more" when
        the hub it has lists only the first few (a server still on the older patchhub.py cuts each list at 10).
        skip: names already in another column (on the PTU, new this patch), left out the same way the hub does.
        Kept for 30 minutes."""
        got = getattr(self, "_ph_concept", None)
        if not got or time.time() - got[0] > patchhub.TTL:
            try:
                got = self._ph_concept = (time.time(), patchhub.ship_matrix()["concept"])
            except Exception as e:
                return {"ok": False, "error": f"Couldn't read the Ship Matrix: {e}"}
        sk = {str(n or "").lower() for n in (skip or [])}
        return {"ok": True, "ships": [s for s in got[1] if s["name"].lower() not in sk]}

    # ---- Twitch drop rewards ticked as claimed
    # Kept by the reward itself and when it was ticked, with your Quantum account like the other personal lists
    # (api_personal, kind "drops"). They used to be kept by "campaign|reward", and the campaign's name isn't always the
    # same (the server's hub says "Luminalia 2956", a copy built here may only have the event's name), so ticks came and
    # went with whichever copy was on screen.
    def _ph_claims(self):
        """[{name, campaign, at}]: every claimed reward. The page matches them to a campaign by name and date."""
        lock = self.__dict__.setdefault("_ph_claim_lock", threading.Lock())
        with lock:
            old = self._settings.pop("patchhub_claimed", None)
            if old:                                              # ticks from before: "campaign|reward"
                for k in old:
                    camp, _, name = str(k).rpartition("|")
                    self._ph_claim_put(name, camp, True)
                self._p_changed("drops")
        self._p_maybe_sync("drops")
        return [{"name": x.get("name"), "campaign": x.get("campaign"), "at": x.get("at")} for x in self._p_live("drops")]

    def _ph_claim_put(self, name, campaign, on, since=None):
        now, key = int(time.time()), re.sub(r"[^a-z0-9]+", "", str(name or "").lower())
        if not key:
            return
        items = self._p("drops")["items"]
        same = [x for x in items if not x.get("deleted") and re.sub(r"[^a-z0-9]+", "", str(x.get("name") or "").lower()) == key
                and (x.get("at") or 0) >= (since if since is not None else now - 120 * 86400)]
        if on and not same:
            did = f"{key[:48]}-{now}"
            items.insert(0, {"id": did, "name": str(name).strip()[:100], "campaign": str(campaign or "").strip()[:100] or None,
                             "at": now, "updated": _ms()})
        if not on:
            for x in same:
                items[items.index(x)] = {"id": x["id"], "deleted": True, "updated": _ms()}

    def patchhub_claim(self, name, campaign=None, on=True, since=None):
        """Tick (or untick) a Twitch drop reward as claimed. since: when its campaign started, so the same reward in a
        later year's campaign is a tick of its own. -> {ok, claimed}"""
        if not str(name or "").strip():
            return {"ok": False, "error": "No reward given"}
        if not isinstance(since, (int, float)):
            since = None
        with self.__dict__.setdefault("_ph_claim_lock", threading.Lock()):       # two quick clicks: one after the other
            self._ph_claim_put(name, campaign, bool(on), since - 2 * 86400 if since else None)
            self._p_changed("drops")
        return {"ok": True, "claimed": self._ph_claims()}

    def patchhub_seen(self, keys):
        """The items you've now seen (their keys), so the rail's count only shows what's new to you."""
        if not isinstance(keys, list):
            return {"ok": False}
        old = [k for k in self._settings.get("patchhub_seen") or [] if k not in keys]
        self._settings["patchhub_seen"] = (old + [str(k)[:160] for k in keys])[-600:]
        self._save_settings()
        return {"ok": True}
