"""Contract details from the Star Citizen Wiki API (api.star-citizen.wiki, built from the game files;
please credit it). For a contract Quantum read from Game.log, it finds the wiki's mission record and
boils it down to what's useful on the Contracts tab: payout, reputation, cargo, where it can send you.

Matching: the log gives the contract's code ("TheCollector_FoodOrder"), which is the mission's
debug_name on the wiki, and its title. /api/missions?filter[query]=... searches both, then
/api/missions/{uuid} has the full record.

These are the mission's template numbers: a payout range, cargo ranges and the places it *can* use.
Your own contract's pickup and drop-off still come from Game.log.

Cached on disk for a week (the data only changes with patches); misses are remembered for a day.
"""
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from sources import netcache
from game import gamefiles

API = "https://api.star-citizen.wiki/api/missions"
PAGES_API = "https://starcitizen.tools/api.php"
UA = {"User-Agent": "Quantum (Star Citizen route planner; github.com/Sammmy1036/Quantum)"}
MISS_TTL = 7 * 86400


def _current(e):
    """Is this saved answer still good? Kept until the wiki has a new game version; "it has none" for a week at most."""
    return bool(e) and netcache.wiki_fresh(e.get("at", 0)) and (bool(e.get("data")) or time.time() - e.get("at", 0) < MISS_TTL)


MAX_PLACES = 12                                   # per group; some missions list dozens


def _get(url, timeout=20):
    with netcache.fetch(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def _title_guesses(name):
    """'DEAD SAINTS -- Rookie Rank, Small Scale Cargo Run' -> that, and 'Rookie Rank, Small Scale Cargo Run'."""
    name = (name or "").strip()
    out = [name] if name else []
    if " -- " in name:
        out.append(name.split(" -- ", 1)[1].strip())
    if ": " in name:
        out.append(name.split(": ", 1)[1].strip())
    return [x for x in dict.fromkeys(out) if len(x) >= 3]


class MissionWiki:
    def __init__(self, cache_dir):
        self.path = Path(cache_dir) / "wiki_missions.json"
        self._lock = threading.Lock()
        self._cache = None

    # ------------------------------------------------------------ cache
    def _load(self):
        if self._cache is None:
            try:
                self._cache = json.loads(self.path.read_text(encoding="utf-8"))
            except Exception:
                self._cache = {}
        return self._cache

    def _save(self):
        try:
            self.path.parent.mkdir(exist_ok=True)
            self.path.write_text(json.dumps(self._cache), encoding="utf-8")
        except OSError:
            pass

    def cached(self, code, name):
        """What's cached for this contract (summary, None for a known miss), or ... if not looked up yet."""
        with self._lock:
            e = self._load().get(f"{code}|{name}")
        if not _current(e):
            return ...
        if e.get("data") and "mine" not in e["data"]:
            return ...                              # cached before mining contracts' materials were kept: look again
        return e.get("data")

    # ------------------------------------------------------------ lookup
    def local(self, code, name):
        """The contract from Quantum's own game data (gamefiles.Contracts), as a summary, or None."""
        files = getattr(self, "files", None)
        if not files:
            return None
        _, c = files.find(code, name, _title_guesses(name) if name else ())
        return files.summary(c) if c else None

    def lookup(self, code, name, system=None):
        """Summary of a contract: Quantum's own game data (this patch's title, reward, cargo, reputation)
        with the wiki's mission record filling in the rest (the places it can send you, blueprints, time
        limits). None if neither has it. Raises OSError-like errors only when the game data doesn't have it
        and the wiki can't be reached."""
        mine = self.local(code, name)
        try:
            wiki = self._wiki_lookup(code, name, system)
        except Exception:
            if mine:
                return mine                         # the wiki is down or rate limited: ours still answers
            raise
        return gamefiles.merge_contract(mine, wiki)

    def _wiki_lookup(self, code, name, system=None):
        hit = self.cached(code, name)
        if hit is not ...:
            return hit
        try:
            rec = self._find(code, name, system)
        except Exception:
            with self._lock:
                e = self._load().get(f"{code}|{name}")
            if e and e.get("data"):
                return e["data"]                    # can't be asked now: the saved copy will do
            raise
        data = summarize(rec) if rec else None
        with self._lock:
            self._load()[f"{code}|{name}"] = {"at": time.time(), "data": data}
            self._save()
        return data

    def _search(self, text):
        q = urllib.parse.urlencode({"filter[query]": text, "page[size]": 50})
        return _get(f"{API}?{q}").get("data") or []

    def _find(self, code, name, system):
        def pick(rows, ok):
            rows = [r for r in rows if ok(r)]
            if system:                                   # the same mission often exists per system
                here = [r for r in rows if system in (r.get("star_systems") or [])]
                rows = here or rows
            return rows[0] if rows else None

        best = None
        if code:
            rows = self._search(code)
            best = pick(rows, lambda r: _norm(r.get("debug_name")) == _norm(code))
        if not best:
            for t in _title_guesses(name):
                rows = self._search(t)
                best = pick(rows, lambda r: _norm(r.get("title")) == _norm(t))
                if best:
                    break
        if not best or not best.get("uuid"):
            return None
        return _get(f"{API}/{urllib.parse.quote(best['uuid'])}", timeout=25).get("data")

    def _or_saved(self, key, fn):
        """fn(), or what's saved under key when the wiki can't be asked."""
        try:
            return fn()
        except Exception:
            with self._lock:
                e = self._load().get(key)
            if e and e.get("data"):
                return e["data"]
            raise

    def page(self, ref=None, code=None, title=None):
        return self._or_saved(f"page|{ref or ''}|{code or ''}|{title or ''}", lambda: self._page(ref, code, title))

    def faction(self, name):
        return self._or_saved(f"faction3|{_norm(name)}", lambda: self._faction(name))

    def wiki_index(self, pages=25):
        return self._or_saved("index", lambda: self._wiki_index(pages))

    # ------------------------------------------------------------ a mission on its own page
    def _page(self, ref=None, code=None, title=None):
        """The full in-app page for one mission (Blueprints → How you get it): the contract summary plus
        its briefing, what has to be done first and what it can lead to. ref is the mission's uuid or
        slug (the last part of its wiki address); without one it's found by its code or title.
        None if the wiki doesn't have it; raises when the wiki can't be reached."""
        key = f"page|{ref or ''}|{code or ''}|{title or ''}"
        with self._lock:
            e = self._load().get(key)
        if _current(e):
            return e.get("data")
        rec = None
        if ref:
            try:
                rec = _get(f"{API}/{urllib.parse.quote(str(ref))}", timeout=25).get("data")
            except urllib.error.HTTPError as err:
                if err.code != 404:
                    raise
        if not rec and (code or title):
            rec = self._find(code, title, None)
        data = page_summary(rec) if rec else None
        with self._lock:
            self._load()[key] = {"at": time.time(), "data": data}
            self._save()
        return data


    # ------------------------------------------------------------ employers and factions (the Missions tab)
    def _page_ranks(self, name):
        """A faction's reputation tracks from its own page on the Star Citizen Wiki (starcitizen.tools), where each
        track ("Bounty Hunting", "Security"…) has a table of levels with the rank's real name and its perk. The
        mission records only carry the game's keys ("Bounty_Rank3"). -> [{name, ranks: [[level, rank name, perk]]}]"""
        q = urllib.parse.urlencode({"action": "parse", "format": "json", "prop": "text", "redirects": 1,
                                    "page": str(name).strip().replace(" ", "_")})
        html = ((_get(f"{PAGES_API}?{q}", timeout=25).get("parse") or {}).get("text") or {}).get("*") or ""
        return page_rank_tracks(html)

    def _faction(self, name):
        """What the wiki knows about a faction: its overview (type, headquarters, area, focus, founded,
        leadership...), description and reputation ranks. The wiki keeps that on each of the faction's missions,
        so one of them is fetched. None when it has none; raises when the wiki can't be reached."""
        key = f"faction3|{_norm(name)}"                 # 3: the ranks' real names (display_name), every scope's ladder
        with self._lock:
            e = self._load().get(key)
        if _current(e):
            return e.get("data")
        rows = _get(f"{API}?" + urllib.parse.urlencode({"filter[faction]": name, "page[size]": 5})).get("data") or []
        fac, ladders, seen = None, [], set()
        for r in rows[:5]:
            f = r.get("faction") if isinstance(r.get("faction"), dict) else None
            if (not f or len(f) < 4 or not f.get("reputation_ladder")) and r.get("uuid"):
                try:
                    f = (_get(f"{API}/{urllib.parse.quote(r['uuid'])}", timeout=25).get("data") or {}).get("faction") or f
                except Exception:
                    pass
            if isinstance(f, dict) and _norm(f.get("name")) == _norm(name):
                fac = fac or f
                for lad in faction_summary(f).get("ladders") or []:      # each mission's own scope (Hauling, Faction standing…)
                    if lad["key"] not in seen:
                        seen.add(lad["key"])
                        ladders.append(lad)
        data = faction_summary(fac) if fac else None
        if data is not None:
            data["ladders"] = ladders or data.get("ladders") or []
        try:
            tracks = self._page_ranks(name)
        except Exception:
            tracks = []
        if data and data.get("ladders"):
            # the game's own ladders, by their real names, with the page's perks where the names match
            data["tracks"] = ladder_tracks(data["ladders"], tracks)
        elif tracks:
            data = data or {"name": name, "overview": [], "description": None, "ranks": [], "url": None}
            data["tracks"] = merge_tracks(tracks, data.get("ranks") or [])
        if tracks:
            data["url"] = data.get("url") or f"https://starcitizen.tools/{urllib.parse.quote(str(name).strip().replace(' ', '_'))}"
        with self._lock:
            self._load()[key] = {"at": time.time(), "data": data}
            self._save()
        return data

    def _wiki_index(self, pages=25):
        """Every mission the wiki lists, boiled down for the Missions tab (used when Quantum's own game data
        isn't on this PC yet). Kept until the wiki has a new game version."""
        key = "index"
        with self._lock:
            e = self._load().get(key)
        if _current(e) and e.get("data"):
            return e["data"]
        out = []
        for page in range(1, pages + 1):
            q = urllib.parse.urlencode({"page[size]": 200, "page[number]": page})
            got = _get(f"{API}?{q}", timeout=30)
            rows = got.get("data") or []
            for m in rows:
                fac = m.get("faction")
                out.append({"title": m.get("title"), "giver": m.get("mission_giver"),
                            "faction": fac.get("name") if isinstance(fac, dict) else fac,
                            "type": m.get("mission_type"), "reward": m.get("reward_min"), "reward_max": m.get("reward_max"),
                            "currency": m.get("reward_currency"), "lawful": not m.get("illegal"), "rank": m.get("rank_index"),
                            "ref": m.get("uuid"), "code": m.get("debug_name"), "systems": m.get("star_systems") or []})
            last = ((got.get("meta") or {}).get("last_page")) or 0
            if not rows or (last and page >= last):
                break
        with self._lock:
            self._load()[key] = {"at": time.time(), "data": out}
            self._save()
        return out


# ------------------------------------------------------------ factions
_FAC_SKIP = {"uuid", "id", "name", "slug", "description", "web_url", "link", "image", "logo", "version", "updated_at",
             "created_at", "class_name", "debug_name"}


def faction_summary(f):
    """A wiki faction record -> {name, overview: [[label, value]], description, ranks: [[name, xp]]}.
    Read loosely: the wiki's field names change now and then, so any plain field is shown under its own name."""
    over, ranks, ladders = [], [], []
    for k, v in f.items():
        if k in _FAC_SKIP or v in (None, "", [], {}):
            continue
        if isinstance(v, dict) and isinstance(v.get("standings"), list):
            # reputation_ladder: {scope_name: "Hauling", standings: [{name: "Delivery_Rank2", display_name: "Junior",
            # min_reputation: 250}, ...]}: the rank's real name is display_name (name is the game's key)
            lad = _ladder(v)
            if lad:
                ladders.append(lad)
                ranks += [[r[0], r[1]] for r in lad["ranks"]]
            continue
        if isinstance(v, list) and v and all(isinstance(x, dict) and isinstance(x.get("standings"), list) for x in v):
            for x in v:
                lad = _ladder(x)
                if lad:
                    ladders.append(lad)
                    ranks += [[r[0], r[1]] for r in lad["ranks"]]
            continue
        if isinstance(v, (str, int, float)) and not isinstance(v, bool):
            over.append([k.replace("_", " ").strip().capitalize(), str(v)])
        elif isinstance(v, list) and v and all(isinstance(x, dict) for x in v):
            for x in v:                             # reputation ranks: [{name, display_name, xp / min_reputation / ...}]
                nm = x.get("display_name") or x.get("label") or x.get("title") or _known_rank(k, x.get("name")) or x.get("name")
                num = next((x[n] for n in ("xp", "xp_required", "min_reputation", "reputation", "threshold", "value", "amount")
                            if isinstance(x.get(n), (int, float))), None)
                if nm:
                    ranks.append([str(nm), num])
        elif isinstance(v, dict):                   # {"reputation": {"ranks": [...]}}
            for x in v.values():
                if isinstance(x, list):
                    ranks += faction_summary({"_r": x})["ranks"]
    return {"name": f.get("name"), "overview": over[:12], "description": _clean_text(f.get("description"))[:1500] or None,
            "ranks": ranks[:20], "ladders": ladders, "url": f.get("web_url")}


def _ladder(v):
    """One reputation ladder -> {name: its scope ("Hauling", "FactionReputation"…), ranks: [[real name, rep needed, key]]},
    lowest first. 'Not eligible' standings (below zero) are kept: they say what a negative standing is called."""
    scope = str(v.get("scope_name") or v.get("scope") or v.get("name") or "Reputation")
    out = []
    for x in v.get("standings") or []:
        if not isinstance(x, dict):
            continue
        key = str(x.get("name") or "")
        nm = x.get("display_name") or x.get("label") or x.get("title") or _known_rank(scope, key) or key
        num = next((x[n] for n in ("min_reputation", "xp", "xp_required", "reputation", "threshold")
                    if isinstance(x.get(n), (int, float)) and not isinstance(x.get(n), bool)), None)
        if nm:
            out.append([str(nm), num, key])
    out.sort(key=lambda r: (r[1] is None, r[1] if r[1] is not None else 0))
    return {"name": _scope_label(scope), "key": scope, "ranks": out} if out else None


# Rank names by the game's key, for a ladder the wiki gives no display names for: the mobiGlas names (Star Citizen
# Wiki, Module:ReputationStyler and the mission records). Index = the key's rank number.
KNOWN_RANKS = {"factionreputation": ["Neutral", "Jr. Contractor", "Contractor", "Sr. Contractor", "Veteran Contractor",
                                     "Head Contractor", "Elite Contractor"],
               "security": ["Applicant", "Security Trainee", "Jr. Security Contractor", "Security Contractor",
                            "Sr. Security Contractor", "Lead Security Contractor", "Elite Security Contractor"],
               "delivery": ["Trainee", "Rookie", "Junior", "Member", "Experienced", "Senior", "Master"],
               "hauling": ["Trainee", "Rookie", "Junior", "Member", "Experienced", "Senior", "Master"],
               "wikelo": ["New Customer", "Very Good Customer", "Very Best Customer"]}


def _known_rank(scope, key):
    """'Delivery_Rank2' in the Hauling ladder -> 'Junior'; '…_NotEligible' -> 'Not eligible'. None when unknown."""
    key = str(key or "")
    if re.search(r"(?i)noteligible$", key):
        return "Not eligible"
    m = re.match(r"^(?:([A-Za-z]+)_)?Rank_?(\d+)$", key)
    if not m:
        return None
    for k in (m.group(1), scope):
        names = KNOWN_RANKS.get(re.sub(r"[^a-z]", "", str(k or "").lower()))
        if names and int(m.group(2)) < len(names):
            return names[int(m.group(2))]
    return None


# The game's scope names, as players see them in the mobiGlas
SCOPE_LABELS = {"factionreputation": "Faction standing", "affinity": "Affinity", "bountyhunting": "Bounty Hunting",
                "delivery": "Hauling", "hauling": "Hauling", "security": "Security", "mercenary": "Mercenary"}


def _scope_label(s):
    s = str(s or "")
    return SCOPE_LABELS.get(re.sub(r"[^a-z]", "", s.lower())) or re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s).replace("_", " ").strip()


# ------------------------------------------------------------ reputation tracks from a faction's page
from html.parser import HTMLParser


class _RankTables(HTMLParser):
    """The Reputation section of a rendered wiki page: each table, with the heading or italic label above it."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.in_rep, self.h, self.label, self.buf = False, None, None, None
        self.tables, self.table, self.row, self.cell, self.lab = [], None, None, None, None
        self.lvl = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("h2", "h3", "h4"):
            self.h, self.buf = tag, []
        elif tag == "table" and self.in_rep:
            self.lvl += 1
            if self.lvl == 1:
                self.table = {"name": self.label, "rows": []}
        elif self.table is not None and tag == "tr":
            self.row = []
        elif self.row is not None and tag in ("td", "th"):
            self.cell = []
        elif tag in ("i", "b") and self.in_rep and self.table is None and self.h is None:
            self.lab = []

    def handle_endtag(self, tag):
        if tag == self.h and self.buf is not None:
            text = re.sub(r"\s+", " ", "".join(self.buf)).replace("[edit]", "").strip()
            if tag == "h2":
                self.in_rep = text.lower().startswith("reputation")
            elif self.in_rep:
                self.label = text
            self.h, self.buf = None, None
        elif tag in ("td", "th") and self.cell is not None and self.row is not None:
            self.row.append(re.sub(r"\s+", " ", "".join(self.cell)).strip())
            self.cell = None
        elif tag == "tr" and self.row is not None and self.table is not None:
            if self.row:
                self.table["rows"].append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            self.lvl -= 1
            if self.lvl == 0:
                self.tables.append(self.table)
                self.table = None
        elif tag in ("i", "b") and self.lab is not None:
            t = re.sub(r"\s+", " ", "".join(self.lab)).strip()
            if 2 < len(t) < 40:
                self.label = t
            self.lab = None

    def handle_data(self, data):
        for b in (self.buf, self.cell, self.lab):
            if b is not None:
                b.append(data)


def page_rank_tracks(html):
    """Rendered page HTML -> [{name, ranks: [[level, rank name, perk]]}], lowest level first."""
    if not html:
        return []
    p = _RankTables()
    try:
        p.feed(html)
    except Exception:
        return []
    out = []
    for t in p.tables:
        rows = t["rows"]
        if len(rows) < 2:
            continue
        head = [c.lower() for c in rows[0]]
        col = lambda *ws: next((i for i, h in enumerate(head) if any(w in h for w in ws)), None)
        li, ni, pi = col("level", "rank #", "tier"), col("rank", "name", "title", "standing"), col("perk", "bonus", "benefit")
        if ni == li:
            ni = None
        ranks = []
        for r in rows[1:]:
            lv_txt = r[li] if li is not None and li < len(r) else (r[0] if r else "")
            m = re.match(r"\s*(-?\d+)\s*[:.\-]?\s*(.*)$", lv_txt or "")
            if not m:
                continue
            name = (r[ni] if ni is not None and ni < len(r) else "") or m.group(2)
            if not name:
                continue
            perk = r[pi] if pi is not None and pi < len(r) else ""
            ranks.append([int(m.group(1)), name.strip()[:60], "" if perk.lower() in ("none", "-", "—") else perk.strip()[:80]])
        if ranks:
            ranks.sort(key=lambda x: x[0])
            out.append({"name": (t["name"] or "Reputation")[:40], "ranks": ranks})
    return out


def ladder_tracks(ladders, page_tracks):
    """The mission records' ladders as the Missions tab's tracks: [{name, ranks: [[name, rep needed, perk, level]]}],
    a perk from the faction's page added where a rank there has the same name. Below-zero standings come first as
    level 0 ("Not eligible", "Hostile")."""
    perks = {}
    for t in page_tracks or []:
        for _lv, nm, perk in t["ranks"]:
            if perk:
                perks[_norm(nm)] = perk
    out = []
    for lad in ladders:
        rs, lv = [], 0
        for nm, rep, key in lad["ranks"]:
            m = re.search(r"Rank_?(\d+)$", key or "")
            level = int(m.group(1)) if m else (0 if (rep or 0) < 0 else lv)
            rs.append([nm, rep, perks.get(_norm(nm), ""), level])
            lv = level + 1
        out.append({"name": lad["name"], "ranks": rs})
    return out


def merge_tracks(tracks, api_ranks):
    """The page's tracks with the rep each rank needs, where the mission records give it: their keys
    ("Bounty_Rank3", "Security_Rank2") are matched to a track by its first word, then rank by rank from the top
    (the page and the game agree on the highest ranks; the game may add a starting or 'not eligible' one below).
    -> [{name, ranks: [[rank name, rep needed or None, perk, level]]}]"""
    by_prefix = {}
    for nm, xp in api_ranks:
        m = re.match(r"^([A-Za-z]+)_Rank_?(\d+)$", str(nm))
        if m:
            by_prefix.setdefault(m.group(1).lower(), []).append((int(m.group(2)), xp))
    out = []
    for t in tracks:
        word = re.sub(r"[^a-z]", "", t["name"].split()[0].lower()) if t["name"] else ""
        api = next((v for k, v in by_prefix.items() if word and (k.startswith(word[:5]) or word.startswith(k[:5]))), None)
        if api is None and len(tracks) == 1 and len(by_prefix) == 1:
            api = next(iter(by_prefix.values()))
        xs = [xp for _i, xp in sorted(api or [])]
        ranks = []
        n = len(t["ranks"])
        for j, (lv, name, perk) in enumerate(t["ranks"]):
            k = len(xs) - (n - j)                    # aligned from the top
            ranks.append([name, xs[k] if 0 <= k < len(xs) else None, perk, lv])
        out.append({"name": t["name"], "ranks": ranks})
    return out


# ------------------------------------------------------------ summary
def _places(group):
    names, seen = [], set()
    for L in group or []:
        n = (L or {}).get("name")
        if n and n not in seen:
            seen.add(n)
            names.append(n)
    return {"names": names[:MAX_PLACES], "more": max(0, len(names) - MAX_PLACES)}


def _orders(orders):
    """hauling_orders -> [{what, scu: [min, max], box, amount: [min, max]}], 'or' options flattened."""
    out = []
    for o in orders or []:
        if not isinstance(o, dict):
            continue
        if o.get("or_options"):
            for group in o["or_options"]:
                out += _orders(group if isinstance(group, list) else [group])
            continue
        items = [i.get("name") for i in o.get("items") or [] if i.get("name")]
        what = o.get("name") or ", ".join(items[:3]) + (f" +{len(items) - 3} more" if len(items) > 3 else "")
        if not what:
            continue
        out.append({"what": what,
                    "scu": [o.get("min_scu"), o.get("max_scu")] if o.get("max_scu") else None,
                    "box": o.get("max_container_size"),
                    "amount": [o.get("min_amount"), o.get("max_amount")] if o.get("max_amount") else None})
    return out


def summarize(m):
    """The parts of a wiki mission record the Contracts tab shows."""
    m = m or {}
    merged = m.get("merged_locations") or {}
    fac = m.get("faction") or {}
    rep = [{"faction": r.get("faction") or r.get("name") or fac.get("name"), "amount": r.get("amount")}
           for r in (m.get("reputation_gained") or []) if isinstance(r, dict) and r.get("amount")]
    rewards = [r.get("name") for r in (m.get("reward_items") or []) if isinstance(r, dict) and r.get("name")]
    bps = []                                      # blueprints come in drop pools: [{drop_chance, items: [...]}]
    for pool in m.get("blueprints") or []:
        if isinstance(pool, dict):
            bps += [i.get("name") for i in pool.get("items") or [] if isinstance(i, dict)] or [pool.get("name")]
    bps = list(dict.fromkeys(bps))
    return {
        "title": m.get("title"), "debug_name": m.get("debug_name"), "type": m.get("mission_type"),
        "giver": m.get("mission_giver"), "faction": fac.get("name"),
        "reward": [m.get("reward_min"), m.get("reward_max")] if m.get("reward_min") or m.get("reward_max") else None,
        "currency": m.get("reward_currency") or "aUEC",
        "rep": rep or ([{"faction": fac.get("name"), "amount": m.get("reputation_amount")}]
                       if m.get("reputation_amount") else []),
        "rank": m.get("rank_index"), "illegal": bool(m.get("illegal")),
        "minutes": m.get("time_to_complete_minutes"),
        "combat": bool(m.get("has_combat")),
        "enemies": [m.get("enemy_count_min"), m.get("enemy_count_max")] if m.get("enemy_count_max") else None,
        "max_players": m.get("max_players_per_instance"), "shareable": m.get("shareable"),
        "cargo": _orders(m.get("hauling_orders")),
        "pickups": _places(merged.get("Locations")),
        "destinations": _places(merged.get("Destinations")),
        "offered_at": _places(merged.get("Availability")),
        "reward_items": rewards[:12], "blueprints": [b for b in bps if b][:12],
        "url": m.get("web_url"), "version": m.get("version"),
        "mine": _mine_tokens(m.get("mission_tokens")),
    }


def _mine_tokens(tok):
    """What a mining contract asks for, from its mission_tokens: {"ResourceType": ["Aluminium"], "MineableType":
    ["Asteroid"], "ResourceType2": ["Iron"], ...} -> [{"what": "Aluminium", "on": "Asteroid", "options": [...]}], in
    the contract's own order (its objectives come in that order). A token with several values is one the game picks
    per contract: those are given as options. The amounts ([AmountToScan]) are only in the mobiGlas."""
    if not isinstance(tok, dict):
        return []
    first = lambda v: v if isinstance(v, str) else (v[0] if isinstance(v, list) and v and isinstance(v[0], str) else None)  # noqa: E731
    out = []
    for k, v in tok.items():
        m = re.fullmatch(r"ResourceType(\d*)", str(k))
        if not m:
            continue
        vals = [str(x).strip() for x in (v if isinstance(v, list) else [v]) if isinstance(x, str) and str(x).strip()]
        if not vals:
            continue
        n = m.group(1)
        on = first(tok.get("MineableType" + n))
        out.append({"n": int(n or 1), "what": vals[0] if len(vals) == 1 else None, "options": vals[:8] if len(vals) > 1 else [],
                    "on": on.strip() if on else None})
    out.sort(key=lambda x: x["n"])
    return [{k: v for k, v in x.items() if k != "n"} for x in out]


def _chain(groups):
    """prerequisite_groups / unlock_groups -> [{title, uuid}] (each mission once)."""
    out, seen = [], set()
    for g in groups or []:
        for m in (g or {}).get("missions") or []:
            t = (m or {}).get("title")
            if t and t not in seen:
                seen.add(t)
                out.append({"title": t, "uuid": m.get("uuid")})
    return out[:20]


def _clean_text(t):
    t = re.sub(r"<[^>]+>", "", str(t or ""))
    t = re.sub(r"~mission\(([^)|]*)[^)]*\)", lambda x: f"[{x.group(1).strip() or '…'}]", t)   # filled in per contract
    return re.sub(r"[ \t]+", " ", t.replace("\\n", "\n")).strip()


def page_summary(m):
    """summarize() plus what the mission's own page in Quantum shows."""
    m = m or {}
    out = summarize(m)
    bp_items = []
    for pool in m.get("blueprints") or []:
        if not isinstance(pool, dict):
            continue
        for i in pool.get("items") or []:
            if isinstance(i, dict) and i.get("name"):
                bp_items.append({"name": i["name"], "uuid": i.get("uuid"), "chance": pool.get("drop_chance")})
    cd = m.get("cooldown") or {}
    out.update({
        "uuid": m.get("uuid"), "description": _clean_text(m.get("description"))[:2500] or None,
        "systems": m.get("star_systems") or [], "once_only": bool(m.get("once_only")),
        "cooldown": cd.get("label") if isinstance(cd, dict) else None,
        "prison": bool(m.get("available_in_prison")),
        "blueprint_items": bp_items[:30],
        "needs_first": _chain(m.get("prerequisite_groups")),
        "leads_to": _chain(m.get("unlock_groups")),
        "pickups": _places(((m.get("merged_locations") or {}).get("Locations"))),
    })
    return out
