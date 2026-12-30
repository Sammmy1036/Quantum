"""Core navigation logic for Stanton Nav. Pure Python, no UI.

Coordinate frames
-----------------
- Global: system-centered cartesian meters (what /showlocation gives). Each star
  system has its own origin, so every position also carries a system name.
- Local:  body-centered meters that rotate with a planet or moon. Surface places,
  and mission markers from Game.log, are in this frame.

Planet rotation: angle = offset + 360 * hours_since_2020-01-01 / day_length.
The offsets are calibrated by the community per patch and drift; NavDB.calibrate()
fixes a body's offset from one /showlocation taken at a known place.
"""
from __future__ import annotations

import json
import math
import re
import time
from dataclasses import asdict, dataclass, field, fields
from pathlib import Path

Vec = tuple[float, float, float]

_NUM = r"(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)"
COORD_RE = re.compile(rf"x\s*:\s*{_NUM}\s*,?\s*y\s*:\s*{_NUM}\s*,?\s*z\s*:\s*{_NUM}", re.I)

PAD_SIZES = ["unknown", "none", "vehicle", "small", "medium", "large", "xl", "hangar"]
SYSTEMS = ["Stanton", "Pyro", "Nyx"]


# ---------------------------------------------------------------- parsing ---
def parse_showlocation(text: str | None) -> Vec | None:
    """Pull x/y/z out of /showlocation clipboard text. Tolerant of formatting."""
    if not text:
        return None
    m = COORD_RE.search(text)
    return (float(m.group(1)), float(m.group(2)), float(m.group(3))) if m else None


# ----------------------------------------------------------- vector utils ---
def sub(a: Vec, b: Vec) -> Vec:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def add(a: Vec, b: Vec) -> Vec:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def norm(a: Vec) -> float:
    return math.sqrt(a[0] ** 2 + a[1] ** 2 + a[2] ** 2)


def dist(a: Vec, b: Vec) -> float:
    return norm(sub(a, b))


def rot_z(v: Vec, angle_rad: float) -> Vec:
    c, s = math.cos(angle_rad), math.sin(angle_rad)
    return (v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2])


def fmt_distance(m: float) -> str:
    a = abs(m)
    if a < 1_000:
        return f"{m:,.0f} m"
    if a < 1_000_000:
        return f"{m / 1_000:,.1f} km"
    if a < 1_000_000_000:
        return f"{m / 1_000_000:,.2f} Mm"
    return f"{m / 1_000_000_000:,.3f} Gm"


def great_circle(lat1, lon1, lat2, lon2, radius) -> tuple[float, float]:
    """(distance_m, initial_heading_deg) along a sphere. 0 deg = north (+z pole)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    d = 2 * radius * math.asin(math.sqrt(min(1.0, h)))
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return d, (math.degrees(math.atan2(y, x)) + 360) % 360


# ------------------------------------------------------------ categories ---
CITIES = {"lorville", "area 18", "area18", "new babbage", "orison"}

# The game data lists Delamar as a planet, but it's a moon-sized asteroid in Nyx's Glaciem Ring.
BODY_KIND = {"Delamar": "asteroid", "Pyro4": "planet"}
# Body centers the community data has wrong. Pyro IV and Fuego lost their Y coordinate (they came out
# ~40 Gm from Pyro V, which Fuego orbits). These are the game-file positions (Star Citizen Wiki
# starmap data) turned into the in-game frame: that data's Pyro is rotated 85.23 deg from the game's,
# checked against a /showlocation at Stanton Gateway and against Pyro I, Monox, Bloom and Pyro V.
BODY_CENTER = {"Pyro4": (-3704137009.2, -43071659047.6, 0.0), "Fuego": (-3780111838.0, -42827195804.3, 0.0)}
# Planets with no surface you can reach in the game yet (all three of Nyx's). With nowhere to land,
# there's no /showlocation to line them up from, so they get no alignment. One the game files now build
# (game_bodies.json from tools/build_game_planet.py gives it its game code) is landable again.
NO_LANDING = {"Nyx I", "Nyx II", "Nyx III"}
# Places the data files as cities that are really stations (Levski is built into Delamar).
# Places taken out of the game that older map data still lists. Removed from the map on load (yours,
# a waypoint you saved under the same name, is left alone).
REMOVED_PLACES = {"port olisar",     # removed from the game in Alpha 3.20.0 (Sept 2023)
                  # Spawn points of the old hijacked-Reclaimer mission, plotted by the community years ago.
                  # They're mission spawns in orbit (100-400 km up), not places, and the importer's name
                  # clash fix gave them " (Cellin)"-style names; starnav even typed the Cellin one a city.
                  "reclaimer hijack spawn point", "reclaimer hijack mission spawn",
                  # Craters on Magda the community plotted in 2020/2021 (one already marked "(old)"); not in
                  # the Star Citizen Wiki's list of Magda's locations.
                  "hhl 2020 - crater", "hhl 2021 - civilian crater",
                  # Invictus Launch Week 2952 (May 2022) at Orison's Vision Center: a one-off event.
                  "fleet week 2022 event halls",
                  "emperean park"}    # misspelt copy of Empyrean Park, on the very same spot
# Like REMOVED_PLACES, but only on one body, for names too generic to drop everywhere: the manufacturer
# halls of that 2952 event, and Dunlow Derby, which the data puts at Crusader's centre (no real position).
REMOVED_ON = {"Crusader": {"main hall", "crusader-tumbril-krueger", "anvil", "aegis", "rsi", "dunlow derby"},
              # Wrecks on the 75 km planet Delamar was until 2021: all on its old surface, which is empty space now that
              # it's a rock 12 km across round Levski.
              "Delamar": {"constellation d", "starfarer d", "freelancer d", "caterpillar a", "cutlass a"}}
# Mission scaffolding the community data picked up: escort markups and asteroids of old escort missions,
# and a raw object container. Never real places.
_JUNK_PLACE = re.compile(r"^(escort mission markup|escort asteroid|objectcontainer-)\s*\d*", re.I)
# Places the game moved to another body, by plain name -> the body they're on now. The community data still
# lists the old spot under the plain name and calls the real, current one "<name> (old Location)" (it has it
# the wrong way round): Paradise Cove moved from Lyria to Wala for Jumptown 2.1, and the Wala one is the one
# with the quantum marker. The current one gets the plain name; the stale copy on the old body goes.
MOVED_PLACES = {"paradise cove": "Wala",
                # Raven's Roost moved from Calliope to microTech in Alpha 3.22. The data lists the old Calliope
                # spot under the plain name and the real one as "Raven's Roost (microTech)".
                "raven's roost": "microTech"}
_OLD_TAG = re.compile(r"\s*\((?:old|former|previous)\s+location\)\s*$", re.I)
STATION_NAMES = {"levski", "grim hex", "grimhex"}   # data calls them landing zones; they're stations


# Bodies that are never lined up, whatever the data says, with the reason the map shows for each.
# Pyro V is a gas giant: nowhere to land and nothing on it to take a /showlocation from (Crusader stays
# alignable: Orison floats in its clouds and turns with it). Fuego has no day length in any data we have
# and nothing on its surface with a QT marker (only caves and an unmarked derelict outpost), so one reading
# couldn't line it up anyway. Take it out of here once its day length is known.
NO_ALIGN = {"Pyro5": "Gas giant: nowhere to land, so there's nothing to line up",
            "Fuego": "Its day length isn't known yet. Land anywhere on Fuego, stand still and type /showlocation "
                     "twice, ten minutes apart: Quantum works the day length out from how far you turned (or finds "
                     "it doesn't turn), and Fuego can be lined up from then on"}
# Bodies in NO_ALIGN only because their day length is unknown: alignable as soon as one is known (measured from
# two readings while standing still, see Api._try_measure_day, or shipped in builtin_calibrations.json /
# game_bodies.json once it's pulled from the game files).
DAY_UNKNOWN = {"Fuego"}
# DAY_UNKNOWN bodies found not to turn at all: the game files give them a rotation speed of 0
# (game_bodies.json "rotation_static", from tools/build_game_planet.py --day), or two readings standing still
# ten minutes apart showed no turn. Their angle is fixed, so one /showlocation lines them up for good.
STILL_BODIES = set()


def day_known(body) -> bool:
    return body.rotation_period_h > 0 or body.name in STILL_BODIES


def can_align(body) -> bool:
    """A planet or moon you can land on, so a /showlocation there can line up its rotation."""
    return (body is not None and body.kind in ("planet", "moon")
            and (body.name not in NO_ALIGN or (body.name in DAY_UNKNOWN and day_known(body)))
            and (body.name not in NO_LANDING or bool(body.internal)))


def align_note(body):
    """Why a body can't be lined up (None when it can, or when it's no reason from NO_ALIGN)."""
    if body is None or can_align(body):
        return None
    return NO_ALIGN.get(body.name)


def normalize(db) -> bool:
    """Fix what the community and game data get wrong about Nyx (see BODY_KIND, NO_LANDING,
    STATION_NAMES). Safe to run any number of times; True if anything changed."""
    changed = False
    for b in db.bodies.values():
        kind = BODY_KIND.get(b.name)
        if kind and b.kind != kind:
            b.kind, changed = kind, True
        center = BODY_CENTER.get(b.name)
        if center and dist(tuple(b.center), center) > 1_000_000:
            b.center, changed = center, True
        # (Fuego's day length may only be known later in the start-up, from settings: its alignment is kept)
        if not can_align(b) and b.kind != "star" and b.name not in DAY_UNKNOWN and (b.calibrated or b.calibration_quality):
            if b.community_offset_deg is not None:
                b.rotation_offset_deg = b.community_offset_deg
            b.calibrated, b.calibrated_at, b.calibrated_place, b.calibration_quality = False, 0.0, "", ""
            changed = True
    def _gone(n, l):
        base = re.sub(r"\s*\(old\)$", "", n.lower()).split(" (")[0]
        return (base in REMOVED_PLACES or base in REMOVED_ON.get(l.body or "", ())
                or bool(_JUNK_PLACE.match(n)))
    for name in [n for n, l in db.locations.items() if l.source == "db" and _gone(n, l)]:
        db.locations.pop(name)
        changed = True
    for loc in db.locations.values():
        if loc.name.split(" (")[0].lower() in STATION_NAMES and loc.category != "station":
            loc.category, changed = "station", True
    if fix_moved_places(db):
        changed = True
    if merge_duplicates(db):
        changed = True
    if merge_renamed(db):
        changed = True
    return changed


def fix_moved_places(db) -> dict:
    """MOVED_PLACES: the current spot gets the plain name ("Paradise Cove (old Location)" on Wala becomes
    "Paradise Cove"), and the data's stale copy on the old body goes. A place of your own under the plain
    name is left alone. Returns {old name: new name} (also kept in db.merged, so routes follow)."""
    out = {}
    for plain_l, body in MOVED_PLACES.items():
        tag = f" ({body.lower()})"                       # "Raven's Roost (microTech)" is the current one too
        def _plain(n):
            n = _OLD_TAG.sub("", n).lower()
            return n[:-len(tag)] if n.endswith(tag) else n
        cur = next((l for l in db.locations.values() if l.source == "db" and l.body == body
                    and _plain(l.name) == plain_l), None)
        if cur is None:
            continue
        plain = _OLD_TAG.sub("", cur.name)
        if plain.lower().endswith(tag):
            plain = plain[:-len(tag)]
        stale = db.locations.get(plain)
        if stale is cur:
            continue
        if stale is not None:
            if stale.source != "db" or stale.body == body:
                continue                                  # yours, or already the right one
            db.locations.pop(plain)
            out[plain] = plain                            # same name, now the current spot
        old = cur.name
        db.locations.pop(old)
        cur.name = plain
        db.locations[plain] = cur
        out[old] = plain
    if out:
        db.merged = {**getattr(db, "merged", {}), **{k: v for k, v in out.items() if k != v}}
    return out


def same_place(a, b, within=3000.0) -> bool:
    """Two records of the same place: same kind and body, within a few km of each other."""
    if a.kind != b.kind or a.body != b.body or a.system != b.system or a.pos is None or b.pos is None:
        return False
    return dist(tuple(a.pos), tuple(b.pos)) < within


def merge_duplicates(db) -> dict:
    """Places listed twice: "Port Tressler" and "Port Tressler (microTech)" a few hundred metres apart, or
    "Finn's Folly" and "Finn's Folly (Hydrona Farm)" on the same spot.
    The import gave a place it had already seen its body's name when a second dataset listed it again;
    those are the same place. The plain name is kept, with anything the copy adds (its category, a QT
    marker, a pad size, notes), and the copy goes. Same-named places that really are elsewhere keep
    their " (Body)" names. Returns {removed name: kept name} (also kept in db.merged, for routes)."""
    merged = {}
    for name, loc in list(db.locations.items()):
        m = re.match(r"^(.*) \(([^)]*)\)$", name)
        if not m or loc.source != "db":
            continue
        keep = db.locations.get(m.group(1))
        if keep is None or keep.source != "db":
            continue
        # "(Body)" copies within a few km; any other "(…)" copy only on the very same spot: "Finn's Folly
        # (Hydrona Farm)" sits exactly on "Finn's Folly", but without the QT marker, so a route to it said
        # "no quantum marker, quantum to Finn's Folly and fly 0 m"
        if not same_place(keep, loc, 3000.0 if m.group(2) in (loc.body or loc.system or "") else 50.0):
            continue
        if not keep.category and loc.category:
            keep.category = loc.category
        keep.qt = keep.qt or loc.qt
        if (keep.pad or "unknown") == "unknown" and loc.pad and loc.pad != "unknown":
            keep.pad = loc.pad
        if not keep.notes and loc.notes:
            keep.notes = loc.notes
        db.locations.pop(name)
        merged[name] = m.group(1)
    db.merged = {**getattr(db, "merged", {}), **merged}
    return merged


OM_NOTE = "Orbital marker over the north pole, worked out from the planet's size"


def ensure_markers(db) -> dict:
    """Every planet and moon gets a stop of its own, "OM-1 (Body)", so anything found on it can go on a route.
    The community data called Aberdeen's just "OM-1" (the first one it met), so looking up "OM-1 (Aberdeen)" found
    nothing; and it has none at all for Pyro and Nyx, where the stop is made from the body's marker distance.
    Returns {old name: new name} so saved routes follow. Safe to run on every start."""
    renamed, has = {}, set()
    for name, loc in list(db.locations.items()):
        if loc.source != "db" or not loc.body or not re.match(r"^OM-\d", name):
            continue
        has.add(loc.body)
        if re.fullmatch(r"OM-\d", name):
            new = f"{name} ({loc.body})"
            db.locations.pop(name)
            if new not in db.locations:
                loc.name = new
                db.locations[new] = loc
            renamed[name] = new
    for b in db.bodies.values():
        if b.kind in ("star", "asteroid") or b.name in has or not b.radius_m:
            continue
        r = b.om_radius_m if b.om_radius_m > b.radius_m * 1.05 else b.radius_m * 1.4
        name = f"OM-1 ({b.name})"
        db.locations[name] = Location(name, "surface", (0.0, 0.0, float(r)), b.name, notes=OM_NOTE, source="db",
                                      system=b.system, qt=True, category="om")
    return renamed


GAME_FILES_NOTE = "Position from the game files"      # starmap_import's NOTE starts with this


def _renamed_pair(old: str, new: str) -> bool:
    """The same name but for its last word: "Samson & Son's Salvage Yard" / "... Salvage Center". At least three
    words must match and the odd one can't hold a number ("Survey Site 7" and "Survey Site 9" are two places)."""
    a, b = (re.findall(r"[a-z0-9]+", n.lower()) for n in (old, new))
    return (len(a) == len(b) >= 4 and a[:-1] == b[:-1] and a[-1] != b[-1]
            and not re.search(r"\d", a[-1] + b[-1]))


def merge_renamed(db) -> dict:
    """Outposts listed twice under two names: the game's own ("Samson & Son's Salvage Center", from the game files)
    and an old or internal one the community data has for the same spot ("Samson & Son's Salvage Yard", or
    "s3b_fob_abnd_002" for Scuttle). merge_duplicates only sees copies that share a name.
    An outpost right on the game files' one (50 m), or within 500 m with the same name but for its last word, is that
    place. The game's name stays. Returns {removed name: kept name} (also in db.merged, so routes follow)."""
    game, old = {}, []
    for loc in db.locations.values():
        if loc.source != "db" or loc.kind != "surface" or loc.category != "outpost" or loc.pos is None:
            continue
        if (loc.notes or "").startswith(GAME_FILES_NOTE):
            game.setdefault((loc.system, loc.body), []).append(loc)
        else:
            old.append(loc)
    merged = {}
    for loc in old:
        near = sorted(((dist(tuple(loc.pos), tuple(g.pos)), g) for g in game.get((loc.system, loc.body), ())),
                      key=lambda x: x[0])
        keep = next((g for d, g in near if d <= 50 or (d <= 500 and _renamed_pair(loc.name, g.name))), None)
        if keep is None:
            continue
        keep.qt = keep.qt or loc.qt
        if (keep.pad or "unknown") == "unknown" and loc.pad and loc.pad != "unknown":
            keep.pad = loc.pad
        keep.pinned = keep.pinned or loc.pinned
        db.locations.pop(loc.name)
        merged[loc.name] = keep.name
    if merged:
        db.merged = {**getattr(db, "merged", {}), **merged}
    return merged
CATEGORY_MAP = {  # community poi_type -> map category
    "Cave": "cave", "Wreck": "wreck", "LandingZone": "city", "Spaceport": "city",
    "OrbitalStation": "station", "CommArray": "comm", "AsteroidBelt": "field", "JumpPoint": "jump",
    **{k: "outpost" for k in ("DerelictOutpost", "Outpost", "ColonialOutpost", "ColonialBunker",
                              "UndergroundFacility", "ForwardOperatingBase", "DistributionCenter",
                              "Druglab", "Scrapyard", "Prison", "StashHouse", "DerelictSettlement",
                              "RacetrackCommunity")},
}


RAW_POI = re.compile(r"^(RastarLocationEntity|Rastar-location|RL_)", re.I)
_TERRAIN = {"rock": "Rocky", "sand": "Sandy", "acidic": "Acidic", "ice": "Icy", "snow": "Snowy"}
_SIZE = {"s": "Small", "m": "Medium", "l": "Large"}


def is_test_poi(name: str) -> bool:
    """Developer test entities the community data picked up (RL_zzz_pu_update_06_06, ..._Test)."""
    return bool(re.match(r"^RL_zzz", name or "", re.I) or re.search(r"_test$", name or "", re.I))


def friendly_poi_name(name: str, poi_type: str = "", body: str = "") -> str:
    """Readable name for places the game files only know by their internal entity name. The game shows
    these as plain markers (a cave, a derelict outpost), so the community data has nothing better:
      RastarLocationEntity-012 (Bloom)          -> Derelict Outpost 012 (Bloom)
      RL_Pyro4_rock01_unoc_001_size04_003_001   -> Rocky Cave 003-001, size 4 (Pyro4)
      RL_col_m_drlct_otpst_occ_002              -> Medium Derelict Outpost 002, occupied (Bloom)
      Area 18 (an AnimalArea on microTech)      -> Animal Area 18 (microTech)
    Names that aren't internal ones come back unchanged."""
    if poi_type == "AnimalArea":
        # The game's wildlife spawn zones on microTech (animallocation_oc018) are listed upstream as just
        # "Area 18", which reads as ArcCorp's city Area18. Say what they are.
        a = re.match(r"^(?:Animal\s+)?Area\s*(\d+)(?:\s*\([^)]*\))?$", name or "", re.I)
        if a:
            return f"Animal Area {a.group(1)}" + (f" ({body})" if body else "")
    if not name or not RAW_POI.match(name):
        return name
    m = re.match(r"^(.*?)\s*\(([^)]*)\)$", name)              # keep an existing "(Body)" suffix
    base, body = (m.group(1), m.group(2)) if m else (name, body)
    tail = f" ({body})" if body else ""
    kind = {"Cave": "Cave", "DerelictOutpost": "Derelict Outpost"}.get(poi_type or "", "")
    c = re.match(r"^RL_[A-Za-z]+\d*[a-z]?_([a-z]+)\d*_(occ|unoc)_\d+_size(\d+)_(\d+)_(\d+)$", base, re.I)
    if c:                                                        # procedural cave
        terrain = _TERRAIN.get(c.group(1).lower(), c.group(1).title())
        return f"{terrain} Cave {c.group(4)}-{c.group(5)}, size {int(c.group(3))}{tail}"
    d = re.match(r"^RL_(?:[A-Za-z]+\d*_)?col_([sml])_drlct_otpst_(occ|unoc)_(\d+)$", base, re.I)
    if d:                                                        # colonial derelict outpost
        occ = ", occupied" if d.group(2).lower() == "occ" else ""
        return f"{_SIZE[d.group(1).lower()]} Derelict Outpost {d.group(3)}{occ}{tail}"
    n = re.match(r"^Rastar(?:LocationEntity|-location)-?(\d*)$", base, re.I)
    if n:
        return f"{kind or 'Derelict Outpost'}{' ' + n.group(1) if n.group(1) else ''}{tail}"
    return f"{kind or 'Unmarked Site'} {base[3:].replace('_', ' ')}{tail}" if base[:3].upper() == "RL_" else name


def classify(name: str, category: str = "") -> str:
    """Map category used for icons and filters."""
    if category:
        return category
    n = name.lower()
    base = n.split(" (")[0]
    if base in CITIES:
        return "city"
    if re.match(r"^om-\d", n):
        return "om"
    if re.match(r"^(arc|cru|hur|mic)-l\d$|^p\d_l\d$", n):
        return "lpoint"
    if "jump point" in n or "jumppoint" in n or n.endswith(" gateway"):
        return "jump"
    # ("port" as a word of its own: "Covalex Transport M9GQ54" isn't a station)
    if base in STATION_NAMES or re.search(r"\bport ", n) or any(k in n for k in (
            "station", "r&r", "everus harbor", "baijini point", "seraphim")):
        return "station"
    if "cave" in n:
        return "cave"
    if any(k in n for k in ("wreck", "graveyard", "derelict", "crash")):
        return "wreck"
    if any(k in n for k in ("mining claim", "child cloud", "cluster", "asteroid")):
        return "field"
    if "comm array" in n:
        return "comm"
    if any(k in n for k in ("shelter", "outpost", "facility", "farm", "mine", "research", "datacenter",
                            "securitycenter", "hq", "base", "depot", "processing", "growery", "stash",
                            "distribution", "workcenter")):
        return "outpost"
    return "poi"


# ------------------------------------------------------------ data model ---
@dataclass
class Body:
    """A star, planet, moon or asteroid."""
    name: str
    center: Vec
    radius_m: float
    rotation_period_h: float = 0.0     # day length; 0 = not rotating
    rotation_offset_deg: float = 0.0   # angle at epoch_utc
    epoch_utc: float = 1577836800.0    # 2020-01-01 00:00 UTC, the community convention
    om_radius_m: float = 0.0           # orbital-marker radius; body zone = 3x this
    system: str = "Stanton"
    internal: str = ""                 # game code, e.g. "Stanton4" for microTech
    kind: str = "planet"               # star | planet | moon | asteroid
    calibrated: bool = False
    calibrated_at: float = 0.0         # unix time of the reading used
    calibrated_place: str = ""
    community_offset_deg: float | None = None   # the imported value, for "Reset"
    calibration_quality: str = ""      # "hangar" (a few km) < "station" (~1 km) < "place" (exact spot)

    def angle(self, t: float) -> float:
        deg = self.rotation_offset_deg
        if self.rotation_period_h > 0:
            deg += 360.0 * ((t - self.epoch_utc) / 3600.0) / self.rotation_period_h
        return math.radians(deg % 360.0)

    def to_local(self, global_pos: Vec, t: float) -> Vec:
        return rot_z(sub(global_pos, self.center), -self.angle(t))

    def to_global(self, local_pos: Vec, t: float) -> Vec:
        return add(rot_z(local_pos, self.angle(t)), self.center)

    def lat_lon_alt(self, local_pos: Vec) -> tuple[float, float, float]:
        r = norm(local_pos) or 1e-9
        lat = math.degrees(math.asin(max(-1.0, min(1.0, local_pos[2] / r))))
        lon = -math.degrees(math.atan2(local_pos[0], local_pos[1]))  # community convention
        return lat, lon, r - self.radius_m


def local_solar_time(body: Body, local_pos: Vec, star_center: Vec, t: float, sign: float = 1.0) -> float:
    """Local time of day (0-24, a 24-hour clock stretched over the planet's own day) at a surface spot:
    12:00 when its star is overhead, 00:00 on the far side. Planets spin about +z, so the angle between
    the spot and the star in the x/y plane is the hour angle. `sign` flips the direction if the game's
    spin turns out to be the other way round."""
    u = rot_z(local_pos, body.angle(t))
    s = sub(star_center, body.center)
    h = math.degrees(math.atan2(u[1], u[0]) - math.atan2(s[1], s[0]))
    h = (h + 180.0) % 360.0 - 180.0
    return (12.0 + sign * h / 15.0) % 24.0


@dataclass
class Location:
    name: str
    kind: str                 # "space" (global coords) or "surface" (body-local coords)
    pos: Vec
    body: str | None = None
    pad: str = "unknown"
    notes: str = ""
    source: str = "user"      # user | db | mission
    system: str = "Stanton"
    qt: bool = False          # has a quantum-travel marker
    pinned: bool = False
    category: str = ""
    created: float = 0.0
    icon: str = ""            # a waypoint's own icon, picked when saving it (ui/js/iconlib.js ids, e.g. "game:cave")


@dataclass
class LegInfo:
    distance_m: float | None
    heading_deg: float | None = None
    surface_distance_m: float | None = None


def _from_dict(cls, d):
    names = {f.name for f in fields(cls)}
    d = {k: v for k, v in d.items() if k in names}
    for k in ("center", "pos"):
        if k in d:
            d[k] = tuple(d[k])
    return cls(**d)


# -------------------------------------------------------------- database ---
@dataclass
class NavDB:
    bodies: dict[str, Body] = field(default_factory=dict)
    locations: dict[str, Location] = field(default_factory=dict)
    path: Path | None = None
    recovered: int = 0          # waypoints put back from waypoints.json on load

    @classmethod
    def load(cls, path: str | Path) -> "NavDB":
        path = Path(path)
        db = cls(path=path)
        if path.exists():
            raw = json.loads(path.read_text(encoding="utf-8"))
            for b in raw.get("bodies", []):
                body = _from_dict(Body, b)
                db.bodies[body.name] = body
            for l in raw.get("locations", []):
                if l.get("source") == "valalol":   # files from the first importer
                    l["source"] = "db"
                loc = _from_dict(Location, l)
                db.locations[loc.name] = loc
        db.recovered = db._load_waypoint_copy()
        normalize(db)
        return db

    # Your waypoints are also kept on their own in waypoints.json, which Quantum never ships. An update
    # that brings a new locations.json (the map data) would otherwise take them with it.
    WAYPOINT_COPY = "waypoints.json"

    def _load_waypoint_copy(self) -> int:
        """Put back waypoints from waypoints.json that locations.json lost. Returns how many."""
        side = self.path.with_name(self.WAYPOINT_COPY) if self.path else None
        if not side or not side.exists():
            return 0
        try:
            rows = json.loads(side.read_text(encoding="utf-8")).get("waypoints", [])
        except (OSError, ValueError, AttributeError):
            return 0
        n = 0
        for l in rows:
            try:
                loc = _from_dict(Location, l)
            except (TypeError, ValueError):
                continue
            have = self.locations.get(loc.name)
            if have is not None and have.source == "user":
                continue                                   # already here
            loc.source = "user"
            if have is not None:                           # the map data now has a place by that name
                loc.name = self.unique_name(loc.name)
            self.locations[loc.name] = loc
            n += 1
        return n

    def save(self) -> None:
        if not self.path:
            return
        data = {"bodies": [asdict(b) for b in self.bodies.values()],
                "locations": [asdict(l) for l in self.locations.values()]}
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
        tmp.replace(self.path)
        side = self.path.with_name(self.WAYPOINT_COPY)
        mine = [asdict(l) for l in self.locations.values() if l.source == "user"]
        if mine or side.exists():
            tmp = side.with_suffix(".tmp")
            tmp.write_text(json.dumps({"waypoints": mine}, indent=1), encoding="utf-8")
            tmp.replace(side)

    def unique_name(self, name: str) -> str:
        if name not in self.locations:
            return name
        i = 2
        while f"{name} ({i})" in self.locations:
            i += 1
        return f"{name} ({i})"

    # --- frames
    def global_pos(self, loc: Location, t: float) -> Vec:
        if loc.kind == "surface" and loc.body in self.bodies:
            return self.bodies[loc.body].to_global(loc.pos, t)
        return loc.pos

    # How far above a surface place a quantum jump to it drops you. The game never takes you down to the city or
    # outpost itself: a jump to Lorville ends some 30 km above it, and you fly the rest. Planets with air stop you
    # higher (above the weather) than airless moons do. Approximate: the dead reckoning and the next /showlocation
    # put you right from there.
    QT_ARRIVAL_ALT_M = {"planet": 30_000.0, "moon": 15_000.0}

    def qt_arrival_pos(self, loc: Location, t: float) -> Vec:
        """Where a quantum jump to `loc` ends: straight above it for a place on a planet or moon (the
        QT_ARRIVAL_ALT_M above), the place itself for anything out in space."""
        if loc.kind == "surface" and loc.body in self.bodies:
            b = self.bodies[loc.body]
            r = norm(loc.pos)
            if r > 0:
                up = self.QT_ARRIVAL_ALT_M.get(b.kind, 15_000.0)
                k = (max(r, b.radius_m) + up) / r
                return b.to_global((loc.pos[0] * k, loc.pos[1] * k, loc.pos[2] * k), t)
        return self.global_pos(loc, t)

    def body_near(self, pos: Vec, system: str | None = None) -> Body | None:
        """The planet/moon whose rotating zone contains pos (3x OM radius, else 1.5x radius)."""
        best, best_d = None, float("inf")
        for b in self.bodies.values():
            if b.radius_m <= 0 or b.kind == "star" or (system and b.system != system):
                continue
            d = dist(pos, b.center)
            zone = 3 * b.om_radius_m if b.om_radius_m > 0 else max(1.5 * b.radius_m, b.radius_m + 50_000)
            if d <= zone and d < best_d:
                best, best_d = b, d
        return best

    def guess_system(self, pos: Vec, hint: str | None = None, gate_seen: bool = False) -> str:
        """Which system a /showlocation position is in: the hint (from Game.log) if we have one,
        else the system whose planet zone contains the point.

        Every system uses the same coordinates, each centred on its own star, so a point in open
        space in one system can sit inside a planet's zone in another (a mission beacon far out in
        Stanton landing in Nyx I's zone, say). Being in another system's planet zone is only enough
        to override the log when the log saw a wormhole/gateway since it named the system
        (gate_seen), or the point is right at that planet (on it or in low orbit), where a
        coincidence is next to impossible."""
        inside = [s for s in SYSTEMS if self.body_near(pos, s)]
        if hint in SYSTEMS and (hint in inside or not inside):
            return hint
        if hint in SYSTEMS and not gate_seen:
            close = []
            for s in inside:
                b = self.body_near(pos, s)
                if b and dist(pos, b.center) <= b.radius_m + 100_000:
                    close.append(s)
            return close[0] if len(close) == 1 else hint
        # Inside a planet's zone in one system only, and not the hinted one: the hint is stale
        # (the log doesn't always say when you go through a wormhole).
        if len(inside) == 1:
            return inside[0]
        return hint if hint in SYSTEMS else (inside[0] if inside else "Stanton")

    def capture(self, name: str, pos: Vec, t: float, system: str, pad="unknown", notes="",
                pinned=False, icon="") -> Location:
        """Save a /showlocation position. Inside a body's zone it is stored body-local,
        so it stays glued to the ground as the planet turns."""
        name = self.unique_name(name)
        body = self.body_near(pos, system)
        if body:
            loc = Location(name, "surface", body.to_local(pos, t), body.name, pad, notes, "user",
                           system, pinned=pinned, created=time.time())
        else:
            loc = Location(name, "space", pos, None, pad, notes, "user", system, pinned=pinned,
                           created=time.time())
        loc.icon = icon or ""
        self.locations[name] = loc
        self.save()
        return loc

    def local_of(self, loc: Location) -> tuple[Body | None, Vec | None]:
        if loc.kind == "surface" and loc.body in self.bodies:
            return self.bodies[loc.body], loc.pos
        return None, None

    # --- calibration
    def calibrate(self, body_name: str, known: Location, player_pos: Vec, t: float) -> dict:
        """The player stands at `known`. Rotate the body's offset so the computed local position
        of the player lines up with the known place. Returns the correction in degrees."""
        b = self.bodies.get(body_name)
        if not b or known.body != body_name or known.kind != "surface":
            return {"ok": False, "error": "Pick a place on the planet you're on"}
        computed = b.to_local(player_pos, t)
        lat_c = b.lat_lon_alt(computed)[0]
        lat_k = b.lat_lon_alt(known.pos)[0]
        if abs(lat_c - lat_k) > 1.0:
            return {"ok": False, "error": f"You don't seem to be at {known.name} "
                                          f"(latitude is off by {abs(lat_c - lat_k):.1f} degrees)"}
        err = math.degrees(math.atan2(known.pos[1], known.pos[0]) - math.atan2(computed[1], computed[0]))
        err = (err + 180) % 360 - 180
        b.rotation_offset_deg = (b.rotation_offset_deg - err) % 360
        b.calibrated, b.calibrated_at, b.calibrated_place = True, t, known.name
        b.calibration_quality = "place"
        self.save()
        return {"ok": True, "correction": err}

    def angle_error(self, body: Body, known: Location, player_pos: Vec, t: float) -> float:
        """How far (degrees of rotation) the map is from putting the player at `known`."""
        computed = body.to_local(player_pos, t)
        err = math.degrees(math.atan2(known.pos[1], known.pos[0]) - math.atan2(computed[1], computed[0]))
        return (err + 180) % 360 - 180

    def auto_calibrate(self, body_name: str, known: Location, player_pos: Vec, t: float,
                       lat_tol: float = 0.3, alt_tol: float = 15_000, quality: str = "place") -> dict:
        """Like calibrate(), but only when the reading clearly is at `known`: latitude and height don't
        depend on the rotation angle, so both must match (within the tolerances) before correcting."""
        b = self.bodies.get(body_name)
        if not b or known.kind != "surface" or known.body != body_name:
            return {"ok": False}
        lat_c, _, alt_c = b.lat_lon_alt(b.to_local(player_pos, t))
        lat_k, _, alt_k = b.lat_lon_alt(known.pos)
        if abs(lat_c - lat_k) > lat_tol or abs(alt_c - alt_k) > alt_tol:
            return {"ok": False, "reason": "not there"}
        err = self.angle_error(b, known, player_pos, t)
        b.rotation_offset_deg = (b.rotation_offset_deg - err) % 360
        b.calibrated, b.calibrated_at, b.calibrated_place = True, t, known.name
        b.calibration_quality = quality
        self.save()
        return {"ok": True, "correction": err}

    # --- navigation
    def leg(self, player: Vec, player_system: str, target: Location, t: float) -> LegInfo:
        if target.system != player_system:
            return LegInfo(None)
        tgt_global = self.global_pos(target, t)
        info = LegInfo(distance_m=dist(player, tgt_global))
        body, local = self.local_of(target)
        if body and self.body_near(player, player_system) is body:
            plat, plon, _ = body.lat_lon_alt(body.to_local(player, t))
            tlat, tlon, _ = body.lat_lon_alt(local)
            info.surface_distance_m, info.heading_deg = great_circle(plat, plon, tlat, tlon, body.radius_m)
        return info

    def route_length(self, start: Vec | None, start_system: str | None, stops: list[str], t: float,
                     arrive=None) -> list:
        """Per-leg distances; None where the leg crosses systems (a jump) or has no start.
        arrive(previous stop, system): where you come out in that system after jumping from the previous
        stop (a gateway), so the leg after a jump is measured from the far side; None if unknown."""
        legs, cur, cur_sys, prev = [], start, start_system, None
        for name in stops:
            loc = self.locations[name]
            g = self.global_pos(loc, t)
            if cur is not None and cur_sys == loc.system:
                legs.append(dist(cur, g))
            else:
                came = arrive(prev, loc.system) if arrive and prev and cur_sys != loc.system else None
                legs.append(dist(came, g) if came is not None else None)
            cur, cur_sys, prev = g, loc.system, name
        return legs

    def optimize(self, start: Vec, start_system: str, stops: list[str], t: float,
                 precedence=(), place_of: dict | None = None) -> list[str]:
        """Shortest order through the stops. Systems are visited one at a time, starting with yours.
        `precedence` is a list of (a, b) pairs where a must come before b, e.g. pickup before drop-off."""
        must_before: dict[str, set] = {}
        for a, b in precedence:
            if a in stops and b in stops and a != b:
                must_before.setdefault(b, set()).add(a)

        place = (lambda n: place_of[n]) if place_of else (lambda n: n)   # stops may be task keys
        by_sys: dict[str, list[str]] = {}
        for n in stops:
            by_sys.setdefault(self.locations[place(n)].system, []).append(n)
        sys_rank = {s: i for i, s in enumerate(sorted(by_sys, key=lambda s: (s != start_system, list(by_sys).index(s))))}

        def order_within(names, origin, inner):
            """Nearest-neighbour then 2-opt / move-one improvements, keeping `inner` (b -> {a}) satisfied."""
            pts = {n: self.global_pos(self.locations[place(n)], t) for n in names}

            def ok(o):
                pos = {n: i for i, n in enumerate(o)}
                return all(pos[a] < pos[b] for b, s_ in inner.items() if b in pos for a in s_ if a in pos)
            remaining, order, p = list(names), [], origin if origin is not None else pts[names[0]]
            start_p = p
            while remaining:  # nearest stop whose prerequisites are already visited
                ready = [n for n in remaining if not (inner.get(n, set()) & set(remaining))] or remaining
                nxt = min(ready, key=lambda n: dist(p, pts[n]))
                order.append(nxt)
                remaining.remove(nxt)
                p = pts[nxt]

            def length(o):
                total, q = 0.0, start_p
                for n in o:
                    total += dist(q, pts[n])
                    q = pts[n]
                return total

            best = length(order)
            improved = True
            while improved:
                improved = False
                cands = []
                for i in range(len(order) - 1):          # 2-opt reversals
                    for j in range(i + 1, len(order)):
                        cands.append(order[:i] + order[i:j + 1][::-1] + order[j + 1:])
                for i in range(len(order)):              # move one stop elsewhere
                    rest = order[:i] + order[i + 1:]
                    for j in range(len(order)):
                        if j != i:
                            cands.append(rest[:j] + [order[i]] + rest[j:])
                for cand in cands:
                    L = length(cand)
                    if L < best - 1e-6 and ok(cand):
                        order, best, improved = cand, L, True
                        break
            return order, pts[order[-1]]

        # Systems one at a time, yours first, but a pickup in another system comes before its drop-off here:
        # each pass takes the stops in one system that can be done now (their pickups are done, or in the
        # same system), so a pickup on Terminus is fetched before the delivery at Grim HEX, and a system
        # is gone back to when a delivery there waits on a pickup elsewhere.
        out, cur, cur_sys, done = [], start, start_system, set()
        left = {sname: list(ns) for sname, ns in by_sys.items()}
        while any(left.values()):
            def doable(sname):
                c = set(left[sname])
                changed = True
                while changed:
                    changed = False
                    for n in list(c):
                        if any(a not in done and a not in c for a in must_before.get(n, ())):
                            c.discard(n)
                            changed = True
                return [n for n in left[sname] if n in c]
            cands = [(sname, doable(sname)) for sname in left if left[sname]]
            cands = [(sname, d) for sname, d in cands if d]
            if not cands:                                  # prerequisites that can't be met (a loop): ignore them
                cands = [(sname, list(left[sname])) for sname in left if left[sname]]
                must_before = {}
            sname, names = min(cands, key=lambda x: (x[0] != cur_sys, sys_rank.get(x[0], 99)))
            inner = {b: {a for a in s_ if a in names} for b, s_ in must_before.items() if b in names}
            order, cur = order_within(names, cur if sname == cur_sys else None, inner)
            out += order
            done.update(order)
            left[sname] = [n for n in left[sname] if n not in done]
            cur_sys = sname
        return out

    # --- guidance back to a place
    def guidance(self, target: Location, player: Vec | None, player_system: str | None, t: float) -> dict:
        """How to get to `target`: straight/ground distance and heading from the player, plus the
        nearest quantum-travel markers to jump to first."""
        out = {"name": target.name, "system": target.system, "body": target.body, "approach": []}
        body, local = self.local_of(target)
        if body:
            lat, lon, alt = body.lat_lon_alt(local)
            out.update(lat=lat, lon=lon, alt=alt)
        # From the player.
        if player is not None and player_system == target.system:
            leg = self.leg(player, player_system, target, t)
            out["distance"] = leg.distance_m
            if leg.heading_deg is not None:
                out["heading"] = leg.heading_deg
                out["ground"] = leg.surface_distance_m
                p_alt = body.lat_lon_alt(body.to_local(player, t))[2]
                out["climb"] = alt - p_alt
        elif player is not None:
            out["other_system"] = True
        # Quantum approach: the QT markers closest to the target.
        cands = []
        for loc in self.locations.values():
            if loc is target or not loc.qt or loc.system != target.system:
                continue
            if body:
                if loc.body != body.name:
                    continue
                clat, clon, calt = body.lat_lon_alt(loc.pos)
                ground, heading = great_circle(clat, clon, lat, lon, body.radius_m)
                cands.append({"name": loc.name, "ground": ground, "heading": heading,
                              "straight": dist(loc.pos, local), "alt": calt,
                              "orbit": calt > 20_000})
            elif target.kind == "space":
                d = dist(self.global_pos(loc, t), target.pos)
                cands.append({"name": loc.name, "straight": d})
        cands.sort(key=lambda c: c.get("ground", c["straight"]))
        out["approach"] = cands[:3]
        out["target_is_qt"] = target.qt
        return out
