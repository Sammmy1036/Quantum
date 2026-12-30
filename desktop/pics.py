"""Pictures of ships, gear, components and commodities, kept on this PC.

They come from the Star Citizen Wiki, UEX and RSI. The page used to load each one from there every time: a gear card
the wiki's full-size original (often 1-3 MB for a card a few hundred pixels wide), a ship card UEX's small picture
and then up to three more looking for a sharper one. Now the page asks this instead (http://127.0.0.1:<port>/p?u=...,
see ui/js/assets.js): the first time, the picture is downloaded once, in a sensible size, shrunk to MAX_PX and kept
in cache/pics; from then on it comes off the disk in a few milliseconds. A picture that can't be fetched here is
answered with a redirect to its own address, so nothing shows less than before.

The Quantum server is asked first (server's picstore.py): it fetches each picture from its site once, for everyone, so a
thousand people looking at the same ship don't make a thousand downloads there. When the server can't help (it's off,
busy, or an older one without this), the picture comes from its own site as before.

Only pictures from HOSTS are handled, over https; the server listens on this PC only.
"""
import hashlib
import http.client
import http.server
import io
import os
import queue
import re
import ssl
import threading
import time
import urllib.parse
from pathlib import Path

import clientid

HOSTS = ("starcitizen.tools", "star-citizen.wiki", "uexcorp.space", "uexcorp.uk", "robertsspaceindustries.com",
         "quantumsc.org")                  # and their subdomains
MAX_PX = 1024                              # longest side of what's kept (a card is 200-600 px wide)
SHARED_OFF = {"old": 6 * 3600, "down": 300, "busy": 30}     # s the server isn't asked for pictures after that
KEEP_AS_IS = 150_000                       # a picture no bigger than this, and small enough, is kept untouched
MAX_BYTES = 20_000_000
MAX_CACHE = 700 << 20                      # the folder is trimmed to 80% of this, longest unused first
PORTS = 3                                  # a browser opens 6 connections per address: three let 18 load at once
WORKERS = 4                                # fetching ahead (warm), gently
BAD_FOR = 3600                             # a picture that failed isn't tried again for this long
COOL = 90                                  # seconds a host is left alone after "too many requests"
EXT = {"image/webp": ".webp", "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif"}
TYPE = {v: k for k, v in EXT.items()}
WIKI_ORIGINAL = re.compile(r"^(https://media\.starcitizen\.tools/)(\w/\w\w)/([^/?]+\.(?:jpe?g|png|webp))$", re.I)


def allowed(url):
    try:
        u = urllib.parse.urlsplit(url)
        host = (u.hostname or "").lower()
        return u.scheme == "https" and u.port in (None, 443) and any(host == h or host.endswith("." + h) for h in HOSTS)
    except ValueError:
        return False


class PicCache:
    def __init__(self, folder, log=None, server=None):
        self.dir = Path(folder)
        self.server = server or (lambda: "")   # -> the Quantum server's address, "" when community features are off
        self._shared_off = 0.0                 # until when the server isn't asked for pictures
        self.log = log or (lambda m: None)
        self._have = {}                    # sha1 of the address -> file name
        self._bad, self._cool = {}, {}     # sha1 -> when it failed; host -> until when it's left alone
        self._lock, self._locks = threading.Lock(), {}
        self._local = threading.local()    # each thread keeps its connections open between pictures
        self._q, self._queued, self._workers = queue.Queue(), set(), 0
        self._bases = None
        self._ssl = ssl.create_default_context()
        try:
            self.dir.mkdir(parents=True, exist_ok=True)
            for p in self.dir.iterdir():
                if p.suffix in TYPE:
                    self._have[p.stem] = p.name
                elif p.suffix == ".part":
                    p.unlink()
        except OSError:
            pass
        threading.Thread(target=self._trim, daemon=True, name="pics-trim").start()

    # ---------------------------------------------------------------- the folder
    @staticmethod
    def key(url):
        return hashlib.sha1(url.encode("utf-8", "replace")).hexdigest()

    def _trim(self):
        time.sleep(20)                     # not while the app is starting
        try:
            files = []
            for p in self.dir.iterdir():
                st = p.stat()
                files.append((st.st_mtime, st.st_size, p))
            total = sum(f[1] for f in files)
            if total <= MAX_CACHE:
                return
            for _, size, p in sorted(files, key=lambda f: f[0]):
                if total <= MAX_CACHE * 0.8:
                    break
                p.unlink()
                self._have.pop(p.stem, None)
                total -= size
        except OSError as e:
            self.log(f"picture cache: {e}")

    def cached(self, url):
        """(content type, bytes) of a picture that's here, or None."""
        k = self.key(url)
        name = self._have.get(k)
        if not name:
            return None
        p = self.dir / name
        try:
            body = p.read_bytes()
            if time.time() - p.stat().st_mtime > 86400:
                os.utime(p)                # still in use: the last to be trimmed
            return TYPE[p.suffix], body
        except OSError:
            self._have.pop(k, None)
            return None

    # ---------------------------------------------------------------- downloading
    @staticmethod
    def _who(host):
        """Who's asking. The Quantum server turns away a "Quantum" that doesn't say which build it is (403, "too old"),
        so it gets the build id that every other call to it carries; nobody else is sent that."""
        if host == "quantumsc.org" or host.endswith(".quantumsc.org"):
            who = clientid.header()
            return {"User-Agent": "Quantum", **({"X-Quantum-Client": who} if who else {})}
        return {"User-Agent": "Mozilla/5.0 Quantum"}

    def _get(self, url, hops=3):
        """(content type, bytes) over a connection this thread keeps open, or raises."""
        u = urllib.parse.urlsplit(url)
        host = u.hostname
        if time.time() < self._cool.get(host, 0):
            raise OSError(f"{host} asked for a pause")
        conns = self._local.__dict__.setdefault("conns", {})
        path = (u.path or "/") + ("?" + u.query if u.query else "")
        path = urllib.parse.quote(path, safe="/%?&=+,;:@()!*'~$-_.")
        for again in (True, False):
            c = conns.get(host)
            fresh = c is None
            if fresh:
                c = conns[host] = http.client.HTTPSConnection(host, timeout=12, context=self._ssl)
            try:
                c.request("GET", path, headers={"Accept": "image/webp,image/*", **self._who(host)})
                r = c.getresponse()
                body = r.read(MAX_BYTES + 1)
                if not r.isclosed():       # more than we take: this connection can't be used again
                    c.close(); conns.pop(host, None)
                break
            except (OSError, http.client.HTTPException):
                c.close(); conns.pop(host, None)
                if fresh or not again:     # (one kept open that the other side has closed: once more on a new one)
                    raise
        if r.status in (301, 302, 303, 307, 308) and hops:
            to = urllib.parse.urljoin(url, r.getheader("Location") or "")
            if not allowed(to):
                raise OSError("redirected elsewhere")
            return self._get(to, hops - 1)
        if r.status in (429, 503):
            self._cool[host] = time.time() + COOL
        if r.status != 200:
            raise OSError(f"HTTP {r.status}")
        if len(body) > MAX_BYTES:
            raise OSError("too big")
        return (r.getheader("Content-Type") or "").split(";")[0].strip().lower(), body

    def _shared(self, url):
        """The server's copy (content type, bytes), ready to keep as it is; None: get it from its own site. Raises HTTP
        404 when the picture's own site says there is none, so that isn't asked again from here."""
        base = (self.server() or "").rstrip("/")
        b = urllib.parse.urlsplit(base)
        if time.time() < self._shared_off or not b.hostname or \
                urllib.parse.urlsplit(url).hostname.endswith(("quantumsc.org", b.hostname)):     # (that's the server's own)
            return None
        conns = self._local.__dict__.setdefault("conns", {})
        path = f"{b.path}/v1/pic/{self.key(url)}.webp?u={urllib.parse.quote(url, safe='')}"
        why = "down"
        for again in (True, False):
            c = conns.get(b.netloc)
            fresh = c is None
            if fresh:
                c = conns[b.netloc] = http.client.HTTPSConnection(b.netloc, timeout=15, context=self._ssl) if b.scheme == "https" \
                    else http.client.HTTPConnection(b.netloc, timeout=15)
            try:
                who = clientid.header()
                c.request("GET", path, headers={"Accept": "image/webp,image/*", "User-Agent": "Quantum", **({"X-Quantum-Client": who} if who else {})})
                r = c.getresponse()
                body = r.read(MAX_BYTES + 1)
                kind = (r.getheader("Content-Type") or "").split(";")[0].strip().lower()
                if r.will_close or not r.isclosed():
                    c.close(); conns.pop(b.netloc, None)
                if r.status == 200 and kind in EXT and body:
                    return kind, body
                if r.status == 404 and b'"no_picture"' in body[:200]:
                    raise OSError("HTTP 404")
                if r.status == 404 and b'"removed"' in body[:200]:
                    return None
                why = "busy" if r.status in (429, 503) else "old" if r.status in (400, 403, 404) else "down"
                if r.status == 400:
                    return None                                  # not one it takes: only this picture
                break
            except (OSError, http.client.HTTPException) as e:
                if str(e) == "HTTP 404":
                    raise
                c.close(); conns.pop(b.netloc, None)
                if fresh or not again:
                    break
        self._shared_off = time.time() + SHARED_OFF[why]
        return None

    def _download(self, url):
        m = WIKI_ORIGINAL.match(url)
        if m:                              # the wiki's own smaller copy first; a picture smaller than that has none
            try:
                return self._get(f"{m.group(1)}thumb/{m.group(2)}/{m.group(3)}/960px-{m.group(3)}")
            except OSError as e:
                if not str(e).startswith("HTTP 4") or "429" in str(e):
                    raise
        return self._get(url)

    @staticmethod
    def _shrink(kind, body):
        """(extension, bytes) to keep."""
        from PIL import Image, features
        im = Image.open(io.BytesIO(body))
        real = Image.MIME.get(im.format, kind)
        if real in EXT and len(body) <= KEEP_AS_IS and max(im.size) <= MAX_PX:
            return EXT[real], body
        if getattr(im, "is_animated", False) and real in EXT:
            return EXT[real], body
        clear = im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info
        im = im.convert("RGBA" if clear else "RGB")
        im.thumbnail((MAX_PX, MAX_PX), Image.LANCZOS)
        out = io.BytesIO()
        if features.check("webp"):
            im.save(out, "WEBP", quality=84, method=3)
            return ".webp", out.getvalue()
        im.save(out, "PNG" if clear else "JPEG", **({} if clear else {"quality": 86}))
        return (".png" if clear else ".jpg"), out.getvalue()

    def fetch(self, url):
        """The picture, downloaded if it isn't here yet: (content type, bytes), or None when it can't be had."""
        got = self.cached(url)
        if got:
            return got
        k = self.key(url)
        if time.time() - self._bad.get(k, 0) < BAD_FOR:
            return None
        with self._lock:
            lock = self._locks.setdefault(k, threading.Lock())
        try:
            with lock:                     # asked for twice at once: downloaded once
                got = self.cached(url)
                if got:
                    return got
                if time.time() - self._bad.get(k, 0) < BAD_FOR:
                    return None            # the other one asking just found out it can't be had
                got = self._shared(url)
                if got:                    # already the right size
                    ext, body = EXT[got[0]], got[1]
                else:
                    ext, body = self._shrink(*self._download(url))
                tmp = self.dir / (k + f".{threading.get_ident()}.part")
                tmp.write_bytes(body)
                os.replace(tmp, self.dir / (k + ext))
                self._have[k] = k + ext
                return TYPE[ext], body
        except Exception as e:             # offline, gone, not a picture: its own address is used instead
            host = urllib.parse.urlsplit(url).hostname
            if time.time() >= self._cool.get(host, 0) and str(e).startswith("HTTP 4"):
                self._bad[k] = time.time()
            self.log(f"picture {url[:120]}: {e}")
            return None
        finally:
            with self._lock:
                self._locks.pop(k, None)

    # ---------------------------------------------------------------- ahead of time
    def warm(self, urls):
        """Fetch these in the background, a few at a time, so they're here when a card scrolls into view."""
        n = 0
        for u in list(urls or [])[:2000]:
            if not isinstance(u, str) or len(u) > 1500 or not allowed(u):
                continue
            k = self.key(u)
            with self._lock:
                if k in self._have or k in self._queued:
                    continue
                self._queued.add(k)
            self._q.put(u); n += 1
        with self._lock:
            while n and self._workers < WORKERS:
                self._workers += 1
                threading.Thread(target=self._work, daemon=True, name="pics-warm").start()
        return n

    def _work(self):
        while True:
            try:
                u = self._q.get(timeout=5)
            except queue.Empty:
                with self._lock:
                    if self._q.empty():
                        self._workers -= 1
                        return
                continue
            try:
                self.fetch(u)
            except Exception as e:
                self.log(f"picture ahead: {e}")
            with self._lock:
                self._queued.discard(self.key(u))
            time.sleep(0.05)               # someone else's server: no rush

    # ---------------------------------------------------------------- the local server
    def bases(self):
        """["http://127.0.0.1:<port>/p?u=", ...], started on first use."""
        with self._lock:
            if self._bases is None:
                cache = self

                class Handler(http.server.BaseHTTPRequestHandler):
                    protocol_version = "HTTP/1.1"          # connections stay open: no new one per picture
                    timeout = 60
                    disable_nagle_algorithm = True

                    def do_GET(self):
                        q = urllib.parse.urlsplit(self.path)
                        url = urllib.parse.parse_qs(q.query).get("u", [""])[0]
                        if q.path != "/p" or len(url) > 1500 or not allowed(url):
                            self.send_response(404)
                            self.send_header("Content-Length", "0")
                            self.end_headers()
                            return
                        got = cache.fetch(url)
                        if got is None:
                            self.send_response(302)
                            self.send_header("Location", url)
                            self.send_header("Cache-Control", "no-store")
                            self.send_header("Content-Length", "0")
                            self.end_headers()
                            return
                        kind, body = got
                        self.send_response(200)
                        self.send_header("Content-Type", kind)
                        self.send_header("Content-Length", str(len(body)))
                        self.send_header("X-Content-Type-Options", "nosniff")
                        self.send_header("Cache-Control", "private, max-age=86400, immutable")
                        self.end_headers()
                        self.wfile.write(body)

                    def log_message(self, *a):
                        pass

                class Server(http.server.ThreadingHTTPServer):
                    daemon_threads = True

                    def handle_error(self, request, client_address):
                        pass                               # the page scrolled on and dropped the request

                bases = []
                for _ in range(PORTS):
                    s = Server(("127.0.0.1", 0), Handler)
                    threading.Thread(target=s.serve_forever, daemon=True, name="pics").start()
                    bases.append(f"http://127.0.0.1:{s.server_address[1]}/p?u=")
                self._bases = bases
            return list(self._bases)

    def status(self):
        size = 0
        try:
            size = sum(p.stat().st_size for p in self.dir.iterdir())
        except OSError:
            pass
        return {"pictures": len(self._have), "bytes": size, "waiting": self._q.qsize()}
