"""Shared rules for data Quantum downloads from other people's services (UEX, the Star Citizen Wiki,
starcitizen.tools, RSI), so the app asks them as little as it can.

Three things live here:

1. The patch gate. Reference data (terminals, commodities, item lists, ships, gear) only really changes
   with a game patch. Instead of fetching it again every day, it's kept until the game version changes,
   with two safety nets:
     - for the first few days after a new patch it's still refreshed daily, because UEX and the wiki
       catch up with a patch over a day or two after it lands;
     - nothing is kept longer than MAX_AGE, in case a patch goes unnoticed.
   The game version comes from whatever the app registers with set_patch_source(): the LIVE Game.log's
   build when there is one (our own data, no API call), otherwise UEX's game_versions list.

2. Backoff. When a service says "too many requests" (HTTP 429, or UEX's requests_limit_reached), every
   fetch to that host stops for a while and callers serve what they already have, instead of each one
   asking again and making it worse.

3. The Star Citizen Wiki's item database (api.star-citizen.wiki). Its data comes from the game files, so what's saved
   is kept until the wiki has a new game version, however long that takes. One tiny request every half hour (its
   /game-versions/default) says which version it has, and whether it's running at all. While it isn't, nothing else is
   asked of it, the saved data stays in use and the page hides its Wiki buttons (wiki_down).
   The Quantum server keeps its own copy of that data and does the asking for everyone (its wikistore.py): it's asked
   first, for the data and for how the wiki is doing, and has answers while the wiki is down. The wiki itself is asked
   only when the server can't help (it's off, down, or older than this).
"""
import io
import json
import threading
import time
import urllib.parse
from pathlib import Path

DAY = 86400
MAX_AGE = 7 * DAY            # reference data is never kept longer than this, patch or not
SETTLE = 3 * DAY             # after a new patch is first seen: refresh daily for this long
SETTLE_TTL = DAY             # ...at this interval (what everything used before the gate)
UNKNOWN_TTL = 3 * DAY        # when no game version is known at all
COOLDOWN = 90                # s to leave a host alone after it says "too many requests"
KEY_TTL = 60                 # s between asks of the patch source

_lock = threading.Lock()
_state = {"dir": None, "seen": {}}         # seen: patch key -> when it was first seen
_source = [None]
_key = [None, 0.0]                          # last patch key, when it was worked out
_cool = {}                                  # host -> until when it's left alone


# ---------------------------------------------------------------- setup
def init(cache_dir):
    """Where the 'first seen' times of game versions are kept between runs."""
    d = Path(cache_dir)
    with _lock:
        _state["dir"] = d
        try:
            _state["seen"] = json.loads((d / "patch_seen.json").read_text(encoding="utf-8")) or {}
        except (OSError, ValueError):
            _state["seen"] = {}
        try:
            w = json.loads((d / "wiki_version.json").read_text(encoding="utf-8"))
            _wiki.update(code=w.get("code"), since=float(w.get("since") or 0))
            _server["old_at"] = float(w.get("old_at") or 0)
        except (OSError, ValueError, TypeError, AttributeError):
            pass


def set_patch_source(fn):
    """fn() -> "log:12913470" / "uex:4.10.2" / None. Prefixed by where it came from, so two different
    sources are never compared with each other (that would look like a patch every time they alternate)."""
    _source[0] = fn
    _key[1] = 0.0


def _save_seen():
    d = _state["dir"]
    if not d:
        return
    try:
        d.mkdir(parents=True, exist_ok=True)
        tmp = d / "patch_seen.json.tmp"
        tmp.write_text(json.dumps(_state["seen"]), encoding="utf-8")
        tmp.replace(d / "patch_seen.json")
    except OSError:
        pass


# ---------------------------------------------------------------- the patch gate
def patch_key():
    """The current game version key, or None. Never raises."""
    now = time.time()
    if now - _key[1] < KEY_TTL:
        return _key[0]
    key = None
    try:
        key = _source[0]() if _source[0] else None
    except Exception:
        key = None
    with _lock:
        _key[0], _key[1] = key, now
        if key and key not in _state["seen"]:
            _state["seen"][key] = now
            # only the newest few are worth keeping
            _state["seen"] = dict(sorted(_state["seen"].items(), key=lambda kv: kv[1])[-20:])
            _save_seen()
    return key


def static_fresh(at, patch, now=None):
    """Is reference data fetched at `at` (under game version key `patch`) still good to use?"""
    now = now or time.time()
    age = now - (at or 0)
    if age >= MAX_AGE:
        return False
    cur = patch_key()
    if not cur or not patch or cur.split(":", 1)[0] != patch.split(":", 1)[0]:
        return age < UNKNOWN_TTL
    if cur != patch:
        return False                                        # a new patch since it was fetched
    first = _state["seen"].get(cur, 0)
    if now - first < SETTLE:
        return age < SETTLE_TTL                             # the patch is new: services are still catching up
    return True


# ---------------------------------------------------------------- backoff
def host_of(url):
    return urllib.parse.urlsplit(url).hostname or url


def cooling(url_or_host):
    """Seconds this host is still being left alone (0 when it can be asked)."""
    host = host_of(url_or_host) if "/" in url_or_host else url_or_host
    with _lock:
        left = _cool.get(host, 0) - time.time()
    return max(0, int(left + 0.999))


def cool(url_or_host, seconds=None):
    """The host said "too many requests": leave it alone for a while (Retry-After if it gave one)."""
    host = host_of(url_or_host) if "/" in url_or_host else url_or_host
    try:
        s = float(seconds) if seconds is not None else COOLDOWN
    except (TypeError, ValueError):
        s = COOLDOWN
    s = min(max(s, 10), 15 * 60)
    with _lock:
        _cool[host] = max(_cool.get(host, 0), time.time() + s)


class Cooling(OSError):
    """Not asked: the host recently said "too many requests". Callers treat it like a network error,
    which every fetcher in the app already handles by serving its cached copy."""


class Down(OSError):
    """The service's own server isn't running. Callers treat it like a network error and use what they have."""


NAMES = {"api.star-citizen.wiki": "the Star Citizen Wiki"}
_down = {}                                  # host -> when it was last said to be down


def _is_down(url, err):
    """Is this error the web server in front of a service saying the service itself isn't there? The wiki's then
    answers a bare "404 page not found" to everything, which isn't "there's no such ship" (that one is JSON), so it
    mustn't be remembered as that. 502, 504 and Cloudflare's 520 to 526 say the same."""
    code = getattr(err, "code", None)
    if host_of(url) not in NAMES:
        return False
    if code in (502, 504) or 520 <= (code or 0) <= 526:
        return True
    if code != 404:
        return False
    try:
        return err.read(200).strip().lower() == b"404 page not found"
    except Exception:
        return False


def _say_down(url):
    host = host_of(url)
    _wiki_set_up(host, False)
    name, now = NAMES.get(host, host), time.time()
    if now - _down.get(host, 0) > 3600:     # once an hour, not once per picture or ship
        _down[host] = now
        print(f"{name[0].upper() + name[1:]} is down at the moment (their side); using the saved data where there is any",
              flush=True)
    return Down(f"{name} is down at the moment")


def guard(url):
    """Call before a request. Raises Cooling while the host is being left alone."""
    if _wiki["watched"] and _wiki["up"] is False and host_of(url) == WIKI_HOST:
        raise Down("the Star Citizen Wiki is down at the moment")      # (the watch says when it's back)
    left = cooling(url)
    if left:
        raise Cooling(f"{host_of(url)} asked us to slow down; trying again in {left} s")


def note_error(url, err):
    """Call with an HTTPError from a request: a 429 (or 503 with Retry-After) starts the cooldown."""
    code = getattr(err, "code", None)
    if code == 429 or (code == 503 and getattr(err, "headers", None) and err.headers.get("Retry-After")):
        cool(url, err.headers.get("Retry-After") if getattr(err, "headers", None) else None)


def fetch(req_or_url, timeout=30, opener=None):
    """urllib.request.urlopen with the guard and the 429 bookkeeping around it. Returns the open
    response (use it in a with-block, as with urlopen)."""
    import urllib.error
    import urllib.request
    url = req_or_url.full_url if hasattr(req_or_url, "full_url") else req_or_url
    if host_of(url) == WIKI_HOST and opener is None:
        got = _server_copy(url, timeout)
        if got is not None:
            return got
    guard(url)
    try:
        r = (opener or urllib.request.urlopen)(req_or_url, timeout=timeout)
        _wiki_set_up(host_of(url), True)
        return r
    except urllib.error.HTTPError as e:
        note_error(url, e)
        if _is_down(url, e):
            raise _say_down(url) from None
        raise


# ---------------------------------------------------------------- the Star Citizen Wiki's item database
WIKI_HOST = "api.star-citizen.wiki"
WIKI_VERSION = f"https://{WIKI_HOST}/api/game-versions/default"
WIKI_UA = {"User-Agent": "Quantum (Star Citizen route planner; github.com/Sammmy1036/Quantum)"}
WATCH_UP, WATCH_DOWN = 30 * 60, 5 * 60      # s between looks while it's running / while it isn't
PRICE_AGE = 7 * DAY                         # shop prices in the wiki's lists, for someone with no UEX prices of their own
# code: the game version its data is from; since: when that version was first seen (what was saved before is out of date)
_wiki = {"code": None, "since": 0.0, "up": None, "watched": False}
_wiki_kick = threading.Event()
live_prices = [None]                        # fn() -> are UEX's own prices there (a token)?


wiki_server = [None]                        # fn() -> the Quantum server's address ("" when community features are off)
_server = {"off": 0.0, "old_at": 0.0, "bumped": 0.0}   # until when it isn't asked; when it last gave something out of date


class _Answer:
    """An answer from the Quantum server, used like the one urlopen gives."""
    status = code = 200

    def __init__(self, body, headers):
        self._f, self.headers = io.BytesIO(body), headers

    def read(self, n=-1):
        return self._f.read(n)

    def getcode(self):
        return 200

    def geturl(self):
        return WIKI_HOST

    def close(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _ask_server(path, timeout):
    """(status, bytes, headers) from the Quantum server, or None when it isn't to be asked or doesn't answer."""
    import gzip
    import urllib.error
    import urllib.request
    try:
        base = (wiki_server[0]() if wiki_server[0] else "") or ""
    except Exception:
        base = ""
    if not base or time.time() < _server["off"]:
        return None
    try:
        import clientid
        who = clientid.header()
    except Exception:
        who = ""
    req = urllib.request.Request(base.rstrip("/") + path, headers={
        "User-Agent": "Quantum", "Accept": "application/json", "Accept-Encoding": "gzip", **({"X-Quantum-Client": who} if who else {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body, h, code = r.read(), r.headers, r.status
            if (h.get("Content-Encoding") or "").lower() == "gzip":
                body = gzip.decompress(body)
            return code, body, h
    except urllib.error.HTTPError as e:
        try:
            body = e.read(2000)
        except Exception:
            body = b""
        if e.code == 503 and b"unavailable" in body or e.code == 404 and b"no_record" in body or e.code in (400, 429):
            return e.code, body, e.headers
        _server["off"] = time.time() + (6 * 3600 if e.code in (403, 404) else 300)      # an older server / in trouble
        return None
    except Exception:
        _server["off"] = time.time() + 300
        return None


def _server_copy(url, timeout):
    """The Quantum server's copy of a wiki answer, or None: ask the wiki. A "no such thing" is raised as the wiki's 404."""
    import urllib.error
    if "/api/" not in url or "/game-versions" in url:
        return None
    got = _ask_server("/v1/wiki/get?u=" + urllib.parse.quote(url, safe=""), max(35, timeout))
    if got is None or got[0] not in (200, 404):
        return None
    if got[0] == 404:
        raise urllib.error.HTTPError(url, 404, "Not Found", got[2], None)
    if got[2].get("X-Wiki-Old"):            # from before the wiki's current version: good for now, asked for again later
        _server["old_at"] = time.time()
        _save_wiki()
    return _Answer(got[1], got[2])


def _save_wiki():
    if _state["dir"] and _wiki["code"]:
        try:
            _state["dir"].mkdir(parents=True, exist_ok=True)
            (_state["dir"] / "wiki_version.json").write_text(
                json.dumps({"code": _wiki["code"], "since": _wiki["since"], "old_at": _server["old_at"]}), encoding="utf-8")
        except OSError:
            pass


def _wiki_set_up(host, up):
    if host != WIKI_HOST or _wiki["up"] is up:
        return
    was, _wiki["up"] = _wiki["up"], up
    if up is False or was is False:
        _wiki_kick.set()                    # the watch tells the app, and looks again sooner


def wiki_down():
    """Has the wiki's item database said it isn't running? (No internet at all doesn't count.)"""
    return _wiki["up"] is False


def wiki_version():
    return _wiki["code"]


def wiki_fresh(at, prices=False):
    """Is wiki data saved at `at` still the wiki's current data? Yes until the wiki has a new game version.
    prices: it holds shop prices too, which move between patches: with no UEX prices to show instead, a week."""
    if not at or at < _wiki["since"]:
        return False
    if prices:
        try:
            own = bool(live_prices[0] and live_prices[0]())
        except Exception:
            own = False
        if not own:
            return time.time() - at < PRICE_AGE
    return True


def wiki_saved(f):
    """(what's saved in this file or None, is it current)."""
    try:
        return json.loads(f.read_text(encoding="utf-8")), wiki_fresh(f.stat().st_mtime)
    except (OSError, ValueError):
        return None, False


def gone(err):
    """Did the wiki answer that it has no such thing (as opposed to not answering)?"""
    return getattr(err, "code", None) == 404


def wiki_check(timeout=15):
    """Ask the wiki which game version it has. -> True when that's a new one."""
    import datetime
    import urllib.error
    import urllib.request
    d = None
    got = _ask_server("/v1/wiki/status", timeout)          # the server knows, so not everybody has to ask the wiki
    if got and got[0] == 200:
        try:
            s = json.loads(got[1].decode("utf-8"))
            if s.get("up") is not None:
                _wiki_set_up(WIKI_HOST, bool(s["up"]))
                d = {"code": s.get("version"), "released_at": s.get("released_at")}
        except (ValueError, AttributeError):
            pass
    if d is None and cooling(WIKI_VERSION):
        return False
    try:
        if d is None:
            with urllib.request.urlopen(urllib.request.Request(WIKI_VERSION, headers=WIKI_UA), timeout=timeout) as r:
                d = json.loads(r.read().decode("utf-8")).get("data") or {}
            _wiki_set_up(WIKI_HOST, True)
    except urllib.error.HTTPError as e:
        note_error(WIKI_VERSION, e)
        if _is_down(WIKI_VERSION, e):
            _say_down(WIKI_VERSION)
        return False
    except Exception:
        return False                        # no internet, or it's slow: nothing learned
    code = d.get("code") if isinstance(d, dict) else None
    now = time.time()
    if code and code == _wiki["code"] and _server["old_at"] and _wiki["up"] and now - _server["old_at"] > 600 \
            and now - _server["bumped"] > 6 * 3600:
        # some of what's saved came from before this version (the wiki was down then): asked for again, now it's back
        _server.update(old_at=0.0, bumped=now)
        _wiki["since"] = now
        _save_wiki()
        return True
    if not code or code == _wiki["code"]:
        return False
    first = _wiki["code"] is None
    since = time.time()
    if first:                               # the first look: only what's older than this version's import goes
        try:
            since = min(since, datetime.datetime.fromisoformat(str(d.get("released_at"))).timestamp() + SETTLE)
        except ValueError:
            since = min(since, time.time() - MAX_AGE)
    with _lock:
        _wiki.update(code=code, since=since)
    _save_wiki()
    print(f"Star Citizen Wiki: its data is from game version {code}", flush=True)
    return True


def wiki_watch(changed):
    """Start keeping an eye on it. changed("version" | "up" | "down") is called when one of those happens."""
    if _wiki["watched"]:
        return
    _wiki["watched"] = True

    def run():
        told = None
        while True:
            _wiki_kick.clear()
            new = wiki_check()
            up = _wiki["up"]
            try:
                if up is not None and up != told:
                    if told is False:
                        print("The Star Citizen Wiki is back", flush=True)
                    if up is False or told is False:
                        changed("up" if up else "down")
                    told = up
                if new:
                    changed("version")
            except Exception as e:
                print(f"wiki watch: {e!r}", flush=True)
            if _wiki_kick.wait(WATCH_DOWN if up is False else WATCH_UP):
                time.sleep(2)               # something else noticed first: look now
    threading.Thread(target=run, daemon=True, name="wiki-watch").start()


def wiki_look():
    """Look now rather than at the next half hour (Star Citizen was just updated, a Wiki button was pressed)."""
    _wiki_kick.set()


def wiki_page_ok(url, timeout=5):
    """Is this page of the wiki's there? Only a clear "no" is a no: when it's slow, the browser can try."""
    import urllib.error
    import urllib.request
    if wiki_down():
        return False
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=WIKI_UA), timeout=timeout):
            _wiki_set_up(WIKI_HOST, True)
            return True
    except urllib.error.HTTPError as e:
        if _is_down(url, e):
            _say_down(url)
            return False
        return e.code not in (404, 410)
    except Exception:
        return True
