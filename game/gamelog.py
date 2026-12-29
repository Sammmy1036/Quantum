"""Contract tracking from Star Citizen's Game.log (read-only, no game hooks).

What the log gives us (formats checked against a real 4.x Game.log):

  Added notification "Contract Accepted:  NAME: " [4] to queue. ... MissionId: [uuid], ObjectiveId: []
  Added notification "New Objective: TEXT: " ... MissionId: [uuid], ObjectiveId: [pickup_..._0]
  <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [uuid], ...
      contract [FTL_Courier_Stanton_...], objectiveId [dropoff_..._0], zoneHostId [id],
      position [x: 884199.1, y: 468607.6, z: -18090.1]      <- exact spot, planet-local meters
  <ObjectiveUpserted> ... mission_id uuid - objective_id X - state MISSION_OBJECTIVE_STATE_COMPLETED
  <MissionEnded> ... mission_id uuid - mission_state MISSION_STATE_COMPLETED
  <EndMission> ... MissionId[uuid] ... CompletionType[Abandon] ...
  <RequestLocationInventory> ... Location[Stanton4_NewBabbage]   <- which system/planet you're at

Notification text can wrap onto following lines, so notifications are buffered until
their MissionId line arrives. Logs from older builds without IDs still work (objectives
then attach to the latest accepted contract).
"""
from __future__ import annotations

import calendar
import hashlib
import json
import math
import os
import re
import secrets
import string
import threading
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path

ZERO_ID = "00000000-0000-0000-0000-000000000000"
RE_TS = re.compile(r"^<(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?Z>")
RE_NOTE = re.compile(r'Added notification "(.*?)"\s*\[\d+\](?:.*?MissionId: \[([0-9a-f-]*)\], ObjectiveId: \[([^\]]*)\])?',
                     re.S)
RE_MARKER = re.compile(r"Creating objective marker: missionId \[([0-9a-f-]+)\].*?contract \[([^\]]*)\].*?"
                       r"objectiveId \[([^\]]+)\].*?zoneHostId \[(\d+)\], position \[x: ([-\d.eE]+), "
                       r"y: ([-\d.eE]+), z: ([-\d.eE]+)\]")
# When the game makes a contract (offered, or accepted) it logs the places it picked for it, by name:
#   <GenerateLocationProperty> Generated Locations - variablename: DropoffLocation_BP[Destination],
#   locations: (Wikelo Emporium Selo Station [1615454559] [TheCollectorsAsteriod_Stanton2])(...) contract: X
# A list of one is where that contract's pickup or drop-off is; a list of several is a choice (any of them).
# The navpoint a marker is paired with, a moment after it's made: "MissionObjectiveMarker_32342[32342] - Paired with
# NavPoint: MISSION_QT_Quantum_Beacon_LongRange_926062977109[926062977109]". A long-range quantum beacon means the spot
# is a mission area far off (the Glaciem Ring Cluster, 20+ Gm from Levski), not something near where you took it.
RE_MARKER_ENT = re.compile(r"markerEntityId \[(\d+)\]")
RE_NAVPOINT = re.compile(r"MissionObjectiveMarker_(\d+)\[\d+\] - Paired with NavPoint: ([^\[\s]+)")
RE_GEN_LOC = re.compile(r"variablename:\s*(\S+)\s*,\s*locations:\s*(.*?)\s*contract:\s*(\S+)")
RE_GEN_ONE = re.compile(r"\(([^\[\)]+?)\s*\[\d+\]\s*(?:\[([^\]]*)\])?\)")
RE_OBJ_STATE = re.compile(r"<ObjectiveUpserted>.*?mission_id ([0-9a-f-]+) - objective_id (\S+) - state (\w+)(?: - created (\d))?")
RE_MISSION_ENDED = re.compile(r"<MissionEnded>.*?mission_id ([0-9a-f-]+) - mission_state (\w+)")
RE_END_MISSION = re.compile(r"<EndMission>.*?MissionId\[([0-9a-f-]+)\].*?CompletionType\[(\w+)\]")
RE_QT_SHIP = re.compile(r"\| ([A-Za-z0-9_]+?)_?\[(\d+)\]\|CSCItemNavigation")
RE_QT_SELECT = re.compile(r"Player has selected point (\S+) as their destination")
RE_QT_START = re.compile(r"Projected Start Location is (.+?) for route to destination (\S+)")
RE_DEATH = re.compile(r"Actor '([^']+)' \[\d+\] ejected from zone '([^']*)' \[\d+\] to zone '([^']+)'")
# A ship destroyed, who the game credits and why: "<Vehicle Destroyed> Vehicle 'ORIG_890Jump_9334…' [9334…] class
# 'ORIG_890Jump' (owner player [8099…], driver [0]) destroyed: reason [BoundaryViolation] level [0] -> [2] … killer
# 'SentimentalCoconut' [8099…]". When the game destroys a ship itself, the killer is its owner.
RE_VEH_DESTROYED = re.compile(r"Vehicle '([^']+)' \[\d+\] class '([^']+)' \(owner player \[(\d+)\][^)]*\) destroyed: "
                              r"reason \[([^\]]*)\] level \[(\d+)\] -> \[(\d+)\].*?killer '([^']*)' \[(\d+)\]")
# Older game versions also logged who killed you on foot: "<Actor Death> CActor::Kill: 'You' [id] in zone '…' killed by
# 'Them' [id] using 'weapon_123' [Class behr_rifle_…] with damage type 'Bullet'". Read if it's there.
RE_ACTOR_KILL = re.compile(r"CActor::Kill: '([^']+)' \[\d+\] in zone '([^']*)' killed by '([^']*)' \[\d+\] using '([^']*)'"
                           r"(?: \[Class ([^\]]+)\])?(?: with damage type '([^']*)')?")
# The game's reasons for destroying a ship, for people
WRECK_REASONS = {"BoundaryViolation": "the game destroyed it for being somewhere it can't go",
                 "Collision": "a collision", "Combat": "weapons fire", "SelfDestruct": "self-destruct",
                 "Crash": "a crash", "Suicide": "self-destruct", "Unknown": "unknown"}
RE_OOC = re.compile(r"OOC_(Stanton|Pyro|Nyx)_\d+[a-z]?_(\w+)", re.I)
RE_INV_MOVE = re.compile(r"<Update Inventory Location> Player \[[^\]]*\] is changing location\. Landing \[(\d+)\] -> "
                         r"\[(\d+)\]\. Location \[(\d+)\] -> \[(\d+)\]")
RE_LOCATION = re.compile(r"<RequestLocationInventory>.*?Location\[([^\]]+)\]")
# Gateway stations have location codes named <system you're in><system the gateway leads to>:
#   Location[RR_JP_StantonPyro]  -> Pyro Gateway Station, in Stanton
#   Location[RR_JP_PyroStanton]  -> Stanton Gateway Station (Pyro), in Pyro
# Coming out of a wormhole you fly through the far station's zone, so this is logged right after a jump.
RE_JP_CODE = re.compile(r"^RR_JP_(Stanton|Pyro|Nyx|Terra|Magnus|Castra)(Stanton|Pyro|Nyx|Terra|Magnus|Castra)$", re.I)
# The Stanton-Nyx link is a temporary one through other systems' gates: Stanton's end is the old Magnus
# gate and Nyx's end is the Castra jump point in the game files. Gate and tunnel names using those mean
# the system on the other side of the link.
GATE_ALIAS = {"Magnus": "Nyx", "Castra": "Stanton"}


def gate_pair(a, b):
    """Two system names from a gateway code or tunnel ('pyro', 'magnus') -> ('Pyro', 'Nyx'). The aliases
    only make sense from the other end of the link (Magnus seen from Stanton is Nyx), so each one is read
    in the context of the other name."""
    a, b = a.capitalize(), b.capitalize()
    if a in GATE_ALIAS and b != GATE_ALIAS[a]:
        a = GATE_ALIAS[a]
    if b in GATE_ALIAS and a != GATE_ALIAS[b]:
        b = GATE_ALIAS[b]
    if a == "Nyx" and b == "Nyx":
        b = "Stanton"
    return a, b
# The wormhole's own zone, e.g. "zone OOC_JumpPoint_stanton_pyro": you're in (or at the mouth of) the
# tunnel between those two systems.
RE_TUNNEL = re.compile(r"OOC_JumpPoint_([A-Za-z]+)_([A-Za-z]+)")
RE_ATC = re.compile(r"(ATC_DataManager_Port_[A-Za-z0-9_\-]+)'? \[(\d+)\]")   # quoted in "ATC '...' [id]" lines
# Rest stops at Lagrange points (ARC-L1..L5, CRU-L1..L5) and the gateway stations log their traffic control with a
# generic name and no place in it: "ATC 'ATC_DataManager-001' [929939662919] clearing 0 entries ... on Reset". Which
# station it is comes from where you are (the jump you just arrived from, or your latest /showlocation).
RE_ATC_GENERIC = re.compile(r"ATC '(ATC_DataManager-\d+)' \[(\d+)\]")
# Lagrange-point station codes, however the game spells them: RR_ARC_L2, RR_arc_l2_station, Stanton3_RR_L2, ARC_L2...
RE_LP_CODE = re.compile(r"(?i)(?:^|_)(?:RR_)?(HUR|CRU|ARC|MIC|Stanton([1-4]))_(?:RR_)?(L[1-5])(?:_|$)")
LP_PREFIX = {"1": "HUR", "2": "CRU", "3": "ARC", "4": "MIC"}
RE_JURISDICTION = re.compile(r"Entered (.+?) Jurisdiction")
# A hospital or clinic's notifications (checking in at the Patient Check-In console, a room or bed given, an
# imprint / regeneration point set, treatment). Kept per place for the Hospital tile on its card.
RE_MEDICAL = re.compile(r"(?i)\b(regenerat\w*|imprint\w*|check(?:ed|ing)?[- ]?in|patient|hospital|clinic|med ?bed|"
                        r"medical (?:bed|bay|room|treatment|care)|treatment|admitted|discharged|"
                        r"(?:room|bed|ward)\s*(?:no\.?|number|#)?\s*\d+)\b")
# Selling at a terminal: the game logs what you sold and where the moment you press Sell (the money comes a moment
# later, through the telemetry). Jobs use it to tell an ore sale from a cargo or salvage sale by what was sold, not
# by the ship you last flew (you sell refined ore on foot, long after you've parked the Prospector).
#   a commodity sold:        "Sending SShopCommoditySellRequest - playerId[..] shopId[..] shopName[..] ... amount[27568.0]
#                             resourceGUID[<uuid>]"   (the amount is the aUEC you get)
#   one bought:              "Sending SShopCommodityBuyRequest ..." (cargo you bought is a trade when you sell it)
#   ore sold to a refinery:  "...OnSellToRefineryPressed", then "Sending SShopRefineryRequest ... shopName[..]" (no amount);
#                             "RefineryTransactionResponse Error ... type[Selling]" right after means it didn't go through
RE_SELL_COMMODITY = re.compile(r"SShopCommodity(Sell|Buy)Request - playerId\[(\d+)\] shopId\[\d+\] shopName\[([^\]]*)\]"
                               r".*?amount\[([\d.]+)\]\s*resourceGUID\[([0-9A-Fa-f-]{36})\]")
RE_SELL_REFINERY = re.compile(r"SShopRefineryRequest - playerId\[(\d+)\] shopId\[\d+\] shopName\[([^\]]*)\]")
RE_MED_ROOM = re.compile(r"(?i)\b(room|bed|ward)\s*(?:no\.?|number|#)?\s*:?\s*([A-Z]?\d+[A-Z]?)\b")
# What you personally are doing, from lines that name you or come from your own terminals:
RE_CHARACTER = re.compile(r"geid (\d+) - accountId \d+ - name (\S+) - state STATE_CURRENT")
RE_COMMS_ATC = re.compile(r"DoEstablishCommunicationCommon: .*? for (\S+) \[\d+\] to track their communication partner "
                          r"(ATC_DataManager_Port_[\w\-]+) \[(\d+)\]")
RE_VEH_READY = re.compile(r"SetVehicleSpawnedInformations - VehicleEntityId: \[\d+\], LandingATCId: \[(\d+)\], "
                          r"LandingArea: (.+?) \[\d+\]")
RE_CHANNEL = re.compile(r"You have (joined|left) (?:the )?channel '(.+?) : ([^']+)'")
RE_CLEAR_DRIVER = re.compile(r"ClearDriver: Local client node \[(\d+)\] releasing control token for '([A-Za-z0-9_]+?)_\d+'")
# The physics stats dump the game writes from time to time lists the planets it has loaded, e.g.
#   PHYSICS INSTANCE STATS BEGIN 3 ... planet cells: 0 [0] meshes: 0 [0] name: OOC_Stanton_4_Microtech
#   ... name: pyro5 ... PHYSICS INSTANCE STATS END
# A system's planets appear when you arrive there through a gateway (the old system's can stay listed
# for a while), so a system that's new since the previous dump is where you've just jumped to.
RE_PHYS_PLANET = re.compile(r"planet cells:.*?name: (\S+)")
RE_PLANET_SYS = re.compile(r"^(?:OOC_)?(Stanton|Pyro|Nyx)(?:_|\d|$)", re.I)
RE_SHOP = re.compile(r"playerId\[(\d+)\] shopId\[\d+\] shopName\[SCShop_([A-Za-z0-9]+)_([A-Za-z0-9_]+)\]"
                     r"(?:.*?itemName\[([A-Za-z0-9_]+)\])?")
# A shop purchase can be for several at once ("quantity[32]" for a stack of missiles)
RE_SHOP_QTY = re.compile(r"\bquantity\[(\d+)\]", re.I)
MAKERS = {"AEGS": "Aegis", "ANVL": "Anvil", "ARGO": "Argo", "BANU": "Banu", "CNOU": "C.O.", "CRUS": "Crusader",
          "DRAK": "Drake", "ESPR": "Esperia", "GAMA": "Gatac", "GLSN": "Gallenson", "GRIN": "Greycat", "KRIG": "Kruger",
          "MISC": "MISC", "MRAI": "Mirai", "ORIG": "Origin", "RSI": "RSI", "TMBL": "Tumbril", "XIAN": "Aopoa", "XNAA": "Aopoa",
          "VNCL": "Vanduul"}

# ---- Ship contacts (the "pirate detector")
# Every ship that streams into your game client's bubble (roughly tens of km round you) writes a line like
#   <ATC_Reset_VehiclesBeingStoredCleared> ATC 'VNCL_Glaive_ShipATCDataManager_932644448094' [932644448094] ...
# That's all Game.log says about other ships: the model and an entity id. No pilot name, no position, nothing
# about whether it's hostile. At a station or city dozens arrive at once (they're parked there); out in the
# open, one turning up is a ship coming to you. Sam's death on Pyro IV (15 Nov 2026): a Galaxy, an Avenger and
# then a Vanduul Glaive streamed in over the 5 minutes before his Centaurus went down, the Glaive 95 s before.
RE_SHIP_ATC = re.compile(r"ATC '([A-Za-z0-9]+_[A-Za-z0-9_]+?)_ShipATCDataManager_(\d+)'")
# Ship models by how worried to be when one shows up out in the open: "interdict" can pull you out of
# quantum or shut your ship down (Mantis, Antares, Warlock), "combat" is a fighter or gunship.
THREAT_INTERDICT = re.compile(r"^(RSI_Mantis|RSI_Scorpius_Antares|AEGS_Avenger_Warlock|MISC_Fury_MIRU|DRAK_Cutlass_Blue)", re.I)
THREAT_COMBAT = re.compile(r"^(VNCL_|ESPR_(Talon|Blade|Prowler)|ANVL_(Hornet|Arrow|Gladiator|Hurricane|Lightning|Hawk|"
                           r"Valkyrie|F7|F8|Terrapin_Medic)|AEGS_(Gladius|Sabre|Vanguard|Eclipse|Redeemer|Hammerhead|"
                           r"Retaliator|Avenger_Stalker|Idris)|DRAK_(Buccaneer|Cutlass_Black|Cutlass_Steel|Corsair|Herald_Ghost)|"
                           r"CRUS_Star_Fighter|CRUS_Ares|RSI_Scorpius|RSI_Polaris|RSI_Perseus|RSI_Constellation_Phoenix_Emerald|"
                           r"MISC_Fury|MRAI_Guardian|ORIG_(325a|350r|M50|85x)|CNOU_Mustang_Delta|BANU_Defender|KRIG_L21|"
                           r"KRIG_P52|GAMA_Syulen_Gunship|AEGS_Avenger$)", re.I)


def onyx_name(code):
    """The game's code for an Onyx Facility (landing there logs Location[Stanton1a_ASD_Delve_Facility_008])
    -> its name, "Onyx Facility S1A8"; else None."""
    m = re.fullmatch(r"(?i)stanton(\d)([a-z])_ASD_Delve_Facility_0*(\d{1,3})", code or "")
    return f"Onyx Facility S{m.group(1)}{m.group(2).upper()}{int(m.group(3))}" if m else None


def ship_threat(code):
    """'VNCL_Glaive' -> 'combat'; 'RSI_Mantis' -> 'interdict'; a hauler or anything else -> 'ship'."""
    return "interdict" if THREAT_INTERDICT.match(code) else "combat" if THREAT_COMBAT.match(code) else "ship"


def vehicle_name(code):
    """'DRAK_Corsair' -> 'Drake Corsair', 'TMBL_Cyclone' -> 'Tumbril Cyclone', 'AEGS_Avenger_Titan' -> 'Aegis Avenger Titan'."""
    parts = code.split("_")
    maker = MAKERS.get(parts[0].upper())
    rest = " ".join(p for p in (parts[1:] if maker else parts) if p)
    return f"{maker} {rest}".strip() if maker else rest


def spaced(word):
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", word).replace("_", " ").strip()


def atc_label(name):
    """'ATC_DataManager_Port_Lawful_Gate_03' -> 'Gate 3'. Generic ids ('Lawful-001') -> None."""
    code = re.sub(r"^ATC_DataManager_Port_", "", name)
    code = re.sub(r"^(Lawful|SemiLawful|Unlawful)[_\-]?", "", code)
    m = re.fullmatch(r"(Gate|Dock|Pad|Hangar)[_\-]?0*(\d+)", code, re.I)
    if m:
        return f"{m.group(1).title()} {int(m.group(2))}"
    if not code or re.fullmatch(r"[\d\-_]+", code) or re.search(r"\d{3}$", code):
        return None
    return spaced(code)
SYSTEM_RE = re.compile(r"^(Stanton|Pyro|Nyx)", re.I)
# Hangar elevators and landing areas streamed in around you carry the system's name, e.g.
# "LoadingPlatformManager_ShipElevator_HangarMediumFront_Nyx", "LandingArea_ShipElevator_HangarMediumFront_Nyx".
# After a wormhole jump these are the first lines in the log that say which system you're in.
RE_HANGAR_SYS = re.compile(r"\b(?:LoadingPlatformManager|LandingArea)_[A-Za-z0-9_]*?_(Stanton|Pyro|Nyx)\b")


def is_interstellar(code: str, name: str = "") -> bool:
    """A contract that goes between systems: HaulCargo_AToB_Interstellar_..., or one whose name says so."""
    return bool(re.search(r"interstellar|inter[-_ ]?system|cross[-_ ]?system", f"{code or ''} {name or ''}", re.I))


def log_time(line: str) -> float | None:
    m = RE_TS.match(line)
    if not m:
        return None
    y, mo, d, h, mi, s, frac = m.groups()
    return calendar.timegm((int(y), int(mo), int(d), int(h), int(mi), int(s))) + float("0." + (frac or "0"))


# Coordinates written in a contract's or objective's text (the RSI Discovery event platforms give them):
# "x:12850032093.79 y:-708225.47 z:565425.10", "X: 1.2, Y: -3.4, Z: 5.6", "Coordinates (1.2, -3.4, 5.6)".
# Same frame as /showlocation: meters, relative to the system's star.
_NUM = r"(-?\d[\d,]*(?:\.\d+)?(?:[eE][-+]?\d+)?)"
RE_COORDS = (re.compile(rf"\bx\s*[:=]\s*{_NUM}\s*,?\s*y\s*[:=]\s*{_NUM}\s*,?\s*z\s*[:=]\s*{_NUM}", re.I),
             re.compile(rf"coord(?:inate)?s?\s*[:\-]?\s*\(?\s*{_NUM}\s*[,;]\s*{_NUM}\s*[,;]\s*{_NUM}", re.I))


def text_coords(text: str):
    """[x, y, z] meters from coordinates written in the text, or None. Tiny numbers (a 1/3 SCU count
    misread as a point) aren't coordinates: real ones are at least a few thousand km from the star."""
    for rx in RE_COORDS:
        m = rx.search(text or "")
        if m:
            try:
                xyz = [float(g.replace(",", "")) for g in m.groups()]
            except ValueError:
                continue
            if math.sqrt(sum(v * v for v in xyz)) > 1e6:
                return xyz
    return None


def objective_key(text: str) -> str:
    return re.sub(r"\d+\s*/\s*\d+", "#/#", text.strip().lower())


# Wikelo-style collection objectives: "Need 0/1 of Berry Blend Smoothie". The items come from anywhere
# (shops, loot, mining); they're handed in at a Wikelo Emporium, any of the three.
NEED_RE = re.compile(r"^need\s+(\d+)\s*/\s*(\d+)\s+(?:scu\s+)?(?:of\s+)?(.+?)\s*$", re.I)
BUY_SUFFIX = "#get"          # id suffix of the "get this item at <place>" step you can add per item


def need_item(text: str):
    """'Need 0/1 of Berry Blend Smoothie' -> (0, 1, 'Berry Blend Smoothie'), else None."""
    m = NEED_RE.match(text or "")
    return (int(m.group(1)), int(m.group(2)), m.group(3)) if m else None


def is_collection(c) -> bool:
    """A collection contract (Wikelo): items gathered anywhere, turned in at an emporium."""
    return "wikelo" in f"{c.code} {c.name}".lower() or any(need_item(o.text) for o in c.objectives)


# Contract types Quantum doesn't track for now: Wikelo collections don't fit the pickup/delivery model
# well. Their code stays in place for when they're turned back on. Bounties are tracked again: they're
# combat jobs (no tracking number), with the target's marker as their stop when the log gives one.
TRACK_COLLECTION = False
TRACK_BOUNTY = True


def is_bounty(c) -> bool:
    return "bounty" in f"{c.code} {c.name}".lower()


COMBAT_WORDS = re.compile(r"(?i)\b(eliminate|kill|take out|takedown|defeat|neutrali[sz]e|assassinat|bounty|gang leader|"
                          r"hostile leader|specific target|clear (?:the )?(?:area|outpost|hostiles)|defend|patrol)\b")


def is_combat(c) -> bool:
    """A job about fighting (a gang leader, a target, hostiles), not moving something."""
    if any(o.kind in ("pickup", "dropoff") for o in c.objectives):
        return False
    return bool(COMBAT_WORDS.search(f"{c.name} {c.code}") or any(o.kind == "combat" for o in c.objectives))


def is_tracked(c) -> bool:
    return (TRACK_COLLECTION or not is_collection(c)) and (TRACK_BOUNTY or not is_bounty(c))


# Objectives with no place at all: mine something anywhere ("Scan And Mine Asteroids" in Recco Battaglia's Minor Mining
# Job). The game gives them no marker and Game.log names no material, so there's nothing to ask a place for. The
# contract's own record (missions_wiki: mission_tokens ResourceType/MineableType) says what to mine; the amounts are
# only in the mobiGlas, so you type them once and count the rocks off.
MINE_OBJ_RE = re.compile(r"(?i)\b(?:scan(?:\s+and|\s*,)?\s+mine|mine\s+(?:\w+\s+)?(?:asteroids?|rocks?|deposits?|ore|minerals?)|"
                         r"(?:locate|find)\b.{0,40}\bmine\b|extract\s+(?:ore|minerals?))")


def roam_mining(text: str):
    """'Scan And Mine Asteroids' -> {"on": "asteroid"}: a mining objective with no place of its own, else None.
    on: "asteroid", "surface" or None (anywhere)."""
    if not MINE_OBJ_RE.search(text or ""):
        return None
    t = (text or "").lower()
    return {"on": "asteroid" if "asteroid" in t else "surface" if re.search(r"\b(surface|ground|planet|moon)\b", t) else None}


def objective_kind(text: str, oid: str = "") -> str:
    o, t = oid.lower(), text.lower()
    if need_item(text):
        return "dropoff"                  # handed in at the emporium
    if o.startswith("pickup") or t.startswith(("collect", "pick up", "pickup", "retrieve", "obtain")):
        return "pickup"
    if o.startswith("dropoff") or t.startswith(("deliver", "drop off", "dropoff")):
        return "dropoff"
    if t.startswith(("kill", "eliminate", "defeat", "destroy", "neutralize", "neutralise", "take out", "track down",
                     "hunt", "locate and", "apprehend", "capture")) or re.search(r"\b(bounty|target)\b", t):
        return "combat"
    return "goto"


def _norm(s: str) -> str:
    s = s.lower().replace("&", " and ")
    return " ".join("".join(c if c.isalnum() else " " for c in s).split())



# The server region you're playing on, from the shard named in the log when you join (<Join PU> ... shard[pub_use1b_...]):
# its datacenter code says where it is. use/usw/usc/use2 US, euw/euc/eun/eus EU, apse2 Australia (Sydney), the other ap*
# (Tokyo, Singapore, Seoul...) Asia. None for a shard name it can't place (the player picks it on the report then).
RE_SHARD = re.compile(r"shard\[([^\]]{3,80})\]")
def shard_region(shard):
    s = str(shard or "").lower()
    m = re.search(r"(?:^|[_\-])(us[a-z]{0,2}\d?|eu[a-z]{0,2}\d?|ap[a-z]{0,3}\d?|au[a-z]{0,2}\d?)", s)
    if not m:
        return None
    c = m.group(1)
    if c.startswith("us"):
        return "US"
    if c.startswith("eu"):
        return "EU"
    if c.startswith("au") or c.startswith("apse2") or c.startswith("apau"):
        return "AUS"
    if c.startswith("ap"):
        return "ASIA"
    return None

class LocationMatcher:
    """Find the database location an objective's text names (longest name wins)."""

    def __init__(self, names):
        self.keys = []
        locs = names if hasattr(names, "values") else None
        names = list(names)
        # A Lagrange point named alone in a mission ("deliver to ARC-L2") means its rest stop, not the empty point
        lp_station = {}
        for name in names:
            m = re.match(r"^((?:ARC|CRU|HUR|MIC)-L[1-5]) \S.* Station$", name)
            if m:
                lp_station[m.group(1)] = name
        for name in names:
            if locs is not None and getattr(locs[name], "category", "") == "jump":
                continue          # "Pyro Gateway" in a mission is the station, not the jump point
            if name in lp_station:
                for v in (name, name.replace("-", ""), name.replace("-", " ") + " station"):
                    self.keys.append((_norm(v), lp_station[name]))
                continue
            variants = {name, re.sub(r"\s*\([^)]*\)\s*$", "", name)}
            m = re.match(r"^(ARC|CRU|HUR|MIC)-(L[1-5]) (.+ Station)$", name)
            if m:
                # "Lively Pathway Station", "ARCL2 Lively Pathway Station", "ArcCorp L2 Lively Pathway Station"
                long = {"ARC": "ArcCorp", "CRU": "Crusader", "HUR": "Hurston", "MIC": "microTech"}[m.group(1)]
                variants |= {m.group(3), f"{m.group(1)}{m.group(2)} {m.group(3)}", f"{long} {m.group(2)} {m.group(3)}",
                             f"{long} {m.group(2)}", f"{long} {m.group(2)} Station"}
            if re.search(r"Gateway Station", name):
                variants |= {v.replace("Gateway Station", "Gateway") for v in list(variants)}
            for v in list(variants):
                if v.lower().startswith("r&r "):
                    variants.add(v[4:])
            for v in variants:
                k = _norm(v)
                if len(k) >= 4 and not re.fullmatch(r"om \d", k):
                    self.keys.append((k, name))
        self.keys.sort(key=lambda kv: -len(kv[0]))

    def match(self, text: str) -> str | None:
        t = f" {_norm(text)} "
        for k, name in self.keys:
            if f" {k} " in t:
                return name
        return None


@dataclass
class Objective:
    id: str
    text: str
    status: str = "active"          # active | done | failed | withdrawn
    kind: str = "goto"
    location: str | None = None     # matched database place, if any
    marker: dict | None = None      # {"body", "system", "pos": [x,y,z] body-local m}
    done_at: float | None = None
    zone: str | None = None         # interior zone (building/station) the marker sits in
    found: str = ""                 # how the place was worked out: text|marker|zone|station|visited|manual
    manual: bool = False            # marked done by you (the game didn't log it)
    item_for: str = ""              # a "get the item" step you added: the id of the item it's for
    space: dict | None = None       # a marker out in open space: {"zone", "offset": [x,y,z], "system", "at"}
    partial: float | None = None    # a pickup the game moved to "in progress" (some of its cargo loaded, not all): when
    roam: dict | None = None        # a mining objective with no place (roam_mining): {"what", "need", "have", "how"}
                                    # how: "wiki" (from the contract's record) or "manual" (typed by you)


@dataclass
class Contract:
    id: str
    name: str
    status: str = "active"          # active | complete | failed | abandoned
    accepted_at: float = 0.0
    updated_at: float = 0.0
    code: str = ""                  # internal contract name, e.g. FTL_Courier_Stanton_Hydrogen_Rank0
    system: str | None = None
    objectives: list[Objective] = field(default_factory=list)
    departed_at: float | None = None   # on the way to the drop-off with the cargo ("out for delivery")
    departed_how: str = ""             # "route" (you set a route to the drop-off in game) or "manual" (in Quantum)
    closed_at: float | None = None
    pickup_code: str = ""              # location code where the cargo was collected
    turn_in: str = ""                  # collection contracts: the emporium to hand the items in at
    turn_in_how: str = ""              # "nearest" (picked by Quantum) or "manual" (picked by you)
    tracking_no: str = ""              # Quantum's own parcel-style number: 1SC + 15 random digits
    coords: list | None = None         # coordinates written in the contract's own text (see text_coords)
    acked: bool = False                # completed and closed out by you: only then it drops into Finished

# "Out for delivery" isn't guessed from time passing or from leaving the elevator: it starts when you set
# your in-game route (quantum destination) to the drop-off, or press "Out for delivery" in Quantum.
GENERIC_TOKENS = {"lawful", "semilawful", "unlawful", "port", "station", "stanton", "pyro", "nyx", "location",
                  "distributioncentre", "distribution", "centre", "center", "datamanager", "outpost",
                  # words in the game's generic markers, never part of a place: "NavPoint_Dynamic_926331618843"
                  # (a dynamic marker in Pyro) scored "point" against "Sky Point" and put you in Nyx
                  "navpoint", "point", "dynamic", "objectcontainer", "container", "marker", "beacon"}
# Codes that are a marker the game made on the fly, not a place: never matched to one by their words.
RE_DYNAMIC_DEST = re.compile(r"(?i)^(?:NavPoint_Dynamic|Dynamic_?NavPoint|NavMarker|ObjectiveMarker)_?\d*")


def _compact(s: str) -> str:
    return "".join(c for c in s.lower() if c.isalnum())


def scu_progress(text: str):
    """'Deliver 3/5 SCU of Aluminum to ...' -> [3, 5]."""
    m = re.search(r"(\d+)\s*/\s*(\d+)\s*SCU", text or "")
    return [int(m.group(1)), int(m.group(2))] if m else None


def contract_cargo(code: str) -> str:
    """'FTL_Courier_Stanton_MedicalSupplies_Rank0_2' -> 'Medical Supplies'."""
    m = re.search(r"_(?:Stanton|Pyro|Nyx)_([A-Za-z]+?)_Rank", code or "")
    if not m:  # 'HaulCargo_SingleToMulti2_RefinedOre_Aluminium_Stanton4_SmallGrade' -> 'Aluminium'
        parts = (code or "").split("_")
        i = next((k for k, p in enumerate(parts) if re.fullmatch(r"(Stanton|Pyro|Nyx)\d*", p)), None)
        if code and code.startswith("HaulCargo") and i and i >= 3:
            words = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", parts[i - 1])
            if parts[i - 2] == "Mixed" and len(words.split()) > 2:
                goods = mixed_goods(parts[i - 1])
                if not goods:
                    return "Mixed cargo"
                # everything to one drop-off (A to B, many to one): all of it goes there; one pickup to several
                # drop-offs: each gets some of it, so "/" (the drop-off's own amount shows when the game gives it)
                one_drop = bool(re.match(r"HaulCargo_(AToB|Multi\d*ToSingle)", code))
                return (" & " if one_drop else " / ").join(goods)
            return words
        return ""
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", m.group(1))


# The short names the game strings together in a mixed haul's contract code: HaulCargo_..._Mixed_PressIceProcFood_...
MIXED_GOODS = {"PressIce": "Pressurized Ice", "ProcFood": "Processed Food", "QTFuel": "Quantum Fuel",
               "HydroFuel": "Hydrogen Fuel", "ShipAmmo": "Ship Ammunition", "Stims": "Stims", "Waste": "Waste",
               "Scrap": "Scrap", "AgriSupplies": "Agricultural Supplies", "AgriSupp": "Agricultural Supplies",
               "MedSupplies": "Medical Supplies", "MedSupp": "Medical Supplies", "Water": "Water",
               "DistWater": "Distilled Water", "Fertilizer": "Fertilizer", "Hydrogen": "Hydrogen",
               "Iodine": "Iodine", "Nitrogen": "Nitrogen", "Oxygen": "Oxygen", "Helium": "Helium",
               "Carbon": "Carbon", "Iron": "Iron", "Copper": "Copper", "Tin": "Tin", "Silicon": "Silicon",
               "Aluminium": "Aluminum", "Aluminum": "Aluminum", "Titanium": "Titanium", "Tungsten": "Tungsten",
               "Corundum": "Corundum", "Quartz": "Quartz", "Gold": "Gold", "Beryl": "Beryl", "Agricium": "Agricium",
               "Hephaestanite": "Hephaestanite", "Laranite": "Laranite", "Taranite": "Taranite", "Bexalite": "Bexalite",
               "Diamond": "Diamond", "Stileron": "Stileron", "Quantanium": "Quantanium", "Ammonia": "Ammonia",
               "Methane": "Methane", "Chlorine": "Chlorine", "Fluorine": "Fluorine", "Mercury": "Mercury",
               "Polymer": "Polymer", "Plastics": "Plastics", "Food": "Processed Food", "Ice": "Pressurized Ice"}


def mixed_goods(blob: str) -> list:
    """'PressIceProcFood' -> ['Pressurized Ice', 'Processed Food']; [] when a part isn't known."""
    keys = sorted(MIXED_GOODS, key=len, reverse=True)
    out, i = [], 0
    while i < len(blob):
        k = next((k for k in keys if blob.startswith(k, i)), None)
        if not k:
            return []
        if MIXED_GOODS[k] not in out:
            out.append(MIXED_GOODS[k])
        i += len(k)
    return out


def default_log_paths():
    suffixes = [r"Program Files\Roberts Space Industries\StarCitizen\LIVE\Game.log",
                r"Roberts Space Industries\StarCitizen\LIVE\Game.log",
                r"Games\Roberts Space Industries\StarCitizen\LIVE\Game.log",
                r"StarCitizen\LIVE\Game.log"]
    out = []
    if os.name == "nt":
        for d in string.ascii_uppercase:
            if os.path.exists(f"{d}:\\"):
                out += [f"{d}:\\{s}" for s in suffixes]
    return out


def running_game_logs():
    """Game.log paths of any running StarCitizen.exe (LIVE, PTU, ...): <channel>\\Bin64\\StarCitizen.exe
    writes <channel>\\Game.log. Windows only; [] elsewhere or if it can't tell."""
    if os.name != "nt":
        return []
    try:
        import ctypes
        from ctypes import wintypes
        psapi, k32 = ctypes.WinDLL("psapi"), ctypes.WinDLL("kernel32")
        k32.OpenProcess.restype = wintypes.HANDLE
        k32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        k32.QueryFullProcessImageNameW.argtypes = (wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR,
                                                   ctypes.POINTER(wintypes.DWORD))
        k32.CloseHandle.argtypes = (wintypes.HANDLE,)
        pids = (wintypes.DWORD * 8192)()
        got = wintypes.DWORD()
        if not psapi.EnumProcesses(ctypes.byref(pids), ctypes.sizeof(pids), ctypes.byref(got)):
            return []
        out = []
        for pid in pids[:got.value // ctypes.sizeof(wintypes.DWORD)]:
            h = k32.OpenProcess(0x1000, False, pid)          # PROCESS_QUERY_LIMITED_INFORMATION
            if not h:
                continue
            try:
                buf, n = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
                if k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)) and \
                        os.path.basename(buf.value).lower() == "starcitizen.exe":
                    out.append(os.path.join(os.path.dirname(os.path.dirname(buf.value)), "Game.log"))
            finally:
                k32.CloseHandle(h)
        return out
    except Exception:
        return []


class ContractTracker(threading.Thread):
    """Tails Game.log and keeps contracts, objective markers and the player's location in
    missions.json. `nav` (a NavDB) is used to place markers on the right planet."""

    def __init__(self, store_path, nav, log_path=None, interval=0.5):
        super().__init__(daemon=True)
        self.store_path = Path(store_path)
        self.nav = nav
        self.matcher = LocationMatcher(nav.locations)
        self.interval = interval
        self.lock = threading.RLock()
        self.contracts: dict[str, Contract] = {}
        self.version = 0
        self.log_sig, self.offset = None, 0
        self.log_path = log_path
        self.status = "idle"
        self.where = {}            # {"code", "system", "body"} from the latest location event
        self.marker_hits = []      # objectives just completed on a planet marker: you were standing there
        self.loc_ids = {}          # game location id -> place, learned from arrivals (kept across sessions)
        self.terminal_at = 0.0     # last time the log showed you using a terminal (the freight elevator's, a kiosk)
        self.space_ids = set()     # location ids the game uses for "out in the system" (flying, or a spawn it couldn't
                                   # place): never a place. Outposts can land you with this id still set, so we key
                                   # those by their pad id instead ("pad:<landing id>").
        self.spawn_unplaced = 0    # when the game last said it couldn't resolve your spawn and used the system instead
        self.cur = {}              # {"id", "landing", "at", "place", "left"}: where the log says you are now
        self.dest_ids = {}         # quantum destination id -> {"place", "n", "ambiguous"}, learned (kept)
        self.player_name = ""
        self.player_geid = ""
        self.activity = None       # latest thing you did that says where you are: {"text", "at"}
        self.vehicle = None        # {"name", "aboard", "at"}: your own ship or ground vehicle
        self.hangar_at = None      # when the game last said "Hangar Request Completed" (you're cleared to land)
        self.in_pu, self.pu_at = False, 0.0   # in the game world (joined the PU) this session, not the launcher or main menu
        self.loading = False       # the game's loading screen is up (from "OpenLoadingScreen" to "Loading screen ... closed")
        self.spawned_at = None     # when you last spawned in the game world (logging in, or respawning after death)
        self.armistice = None      # (inside: bool, at)
        self.region = None         # the server region you joined: ("US"|"EU"|"AUS"|"ASIA", shard name, at), from <Join PU>
        self.tel_log = None        # this session: did the game start its telemetry server? (telemetry.py)
        self.contacts = []         # ships that streamed in near you: {"id", "code", "name", "threat", "at", "safe"}
        self.qt = {}               # current/last jump: {"dest", "ship", "start", "selected", "arrived", "place"}
        self.sales = []            # what you sold or bought at terminals (newest last): {"at", "how" (sell | buy | refinery),
                                   # "shop", "amount", "guid"}; session_stats matches a sale to the money (Jobs)
        self._refinery_sell_at = 0.0
        self.build = ""            # game build number, e.g. "12660092" (calibrations are tagged with it)
        self.build_log = None      # the Game.log that build was read from (LIVE's or a test channel's)
        self._build_read = False   # read from this log yet (it's read again for every new game session)
        self.branch = ""           # release from the log ("4.10.0"; a hotfix like 4.10.2 can still say 4.10.0)
        self.zone_bodies = {}      # zoneHostId -> body name, learned per game session
        self.zone_places = {}      # zoneHostId -> place name (buildings/stations), learned per session
        self._marker_ents = {}     # markerEntityId -> (missionId, objectiveId), for the navpoint pairing line
        self.code_places = {}      # contract type + objective -> place you set (kept across sessions)
        self.gen_places = {}       # contract type + pickup/dropoff -> places the game logged for it
        self.atc = {}              # entity id -> "ATC_DataManager_Port_..." name (station traffic control)
        self.purchases = []        # items you bought at a shop (newest last): {"item", "shop", "where", "at", "n"}
        self.purchase_n = 0
        self.medical = []          # hospital / clinic notifications (newest last): {"text", "at", "place", "room"}
        self.player_ref = None     # set by the app: () -> (global pos, system, time) of your last /showlocation
        self.phys_systems = []     # systems whose planets the last physics stats dump listed (this session)
        self.tunnel = None         # last wormhole the log mentioned: {"pair": ("Stanton", "Pyro"), "at"}
        self.last_gate = None      # last gateway station the log put you at: {"in": "Pyro", "to": "Nyx", "at"}
        self._phys = None          # systems seen in the dump being read now
        self._pending = None       # buffered multi-line notification
        self._reopen = False
        self.game_running = False
        self.proc_seen = False
        self.last_growth = 0.0       # when the game last added lines while Quantum watched (not catch-up)
        self._seen = None            # (signature, size) at the previous pass
        self.log_note = ""
        self._stop = threading.Event()
        self._load()
        if self.recheck_markers():
            self._save()
        if not self.log_path:
            self.log_path = next((p for p in default_log_paths() if os.path.isfile(p)), None)

    # ---------------------------------------------------------- persistence
    def _load(self):
        try:
            raw = json.loads(self.store_path.read_text(encoding="utf-8"))
        except Exception:
            return
        self.log_path = self.log_path or raw.get("log_path")
        self.log_sig, self.offset = raw.get("log_sig"), raw.get("offset", 0)
        self.in_pu, self.pu_at = bool(raw.get("in_pu")), float(raw.get("pu_at") or 0)   # same game session as the offset
        self.where, self.zone_bodies = raw.get("where", {}), raw.get("zone_bodies", {})
        self.build = raw.get("build", "")
        self.build_log = raw.get("build_log") or (self.log_path if self.build else None)
        self.phys_systems = raw.get("phys_systems", [])
        self.loc_ids, self.cur = raw.get("loc_ids", {}), raw.get("cur", {})
        self.space_ids = set(str(x) for x in raw.get("space_ids", []) if x)
        for k in self.space_ids:
            self.loc_ids.pop(k, None)             # an older build may have learned the system id as a place
        self.dest_ids, self.qt = raw.get("dest_ids", {}), raw.get("qt", {})
        self.zone_places, self.atc = raw.get("zone_places", {}), {int(k): v for k, v in raw.get("atc", {}).items()}
        self.medical = [m for m in raw.get("medical", []) if isinstance(m, dict) and m.get("text")][-40:]
        self.code_places = raw.get("code_places", {}) if isinstance(raw.get("code_places"), dict) else {}
        self.gen_places = raw.get("gen_places", {}) if isinstance(raw.get("gen_places"), dict) else {}
        for c in raw.get("contracts", []):
            if "id" not in (c.get("objectives") or [{}])[0] and c.get("objectives"):
                continue  # file from the older text-only tracker
            c["objectives"] = [Objective(**{k: v for k, v in o.items() if k in Objective.__dataclass_fields__})
                               for o in c.get("objectives", [])]
            con = Contract(**{k: v for k, v in c.items() if k in Contract.__dataclass_fields__})
            if "acked" not in c and con.status != "active":
                con.acked = True                  # finished before close-out existed: keep it in Finished
            self.contracts[con.id] = con

    def _save(self):
        data = {"log_path": self.log_path, "log_sig": self.log_sig, "offset": self.offset,
                "where": self.where, "zone_bodies": self.zone_bodies, "build": self.build, "build_log": self.build_log,
                "loc_ids": self.loc_ids, "space_ids": sorted(self.space_ids)[-50:], "cur": self.cur, "in_pu": self.in_pu, "pu_at": self.pu_at, "dest_ids": self.dest_ids, "qt": self.qt, "zone_places": self.zone_places, "code_places": self.code_places, "gen_places": self.gen_places,
                "phys_systems": self.phys_systems,
                "atc": {str(k): v for k, v in self.atc.items()}, "medical": self.medical[-40:],
                "contracts": [asdict(c) for c in self.contracts.values()]}
        tmp = self.store_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
        tmp.replace(self.store_path)

    def _changed(self):
        self.version += 1
        self._save()

    # -------------------------------------------------------------- public
    def set_log_path(self, path):
        with self.lock:
            if path == self.log_path:
                return
            self.log_path, self.log_sig, self.offset, self._reopen = path, None, 0, True
            self._save()

    def relink(self):
        """Re-resolve places after the location database changes."""
        with self.lock:
            self.matcher = LocationMatcher(self.nav.locations)
            self.recheck_markers()
            for c in self.contracts.values():
                for o in c.objectives:
                    # Places you set, learned ones and hand-ins stay; only text/marker matches are redone.
                    if o.item_for or need_item(o.text) or o.found in ("manual", "visited", "zone", "station"):
                        if o.location and o.location not in self.nav.locations and not need_item(o.text):
                            o.location = None               # that place was deleted
                        continue
                    o.location = self._match_location(o)
            self._changed()

    def dismiss(self, cid):
        with self.lock:
            self.contracts.pop(cid, None)
            self._changed()

    def close_out(self, cid):
        """A delivered contract stays up top until you close it out; then it goes to Finished."""
        with self.lock:
            c = self.contracts.get(cid)
            if c:
                c.acked = True
                self._changed()

    def clear_finished(self):
        with self.lock:
            self.contracts = {k: c for k, c in self.contracts.items()
                              if c.status == "active" or (c.status == "complete" and not c.acked)}
            self._changed()

    def snapshot(self):
        """Contracts for the UI, newest first, with readable labels filled in. The game only
        announces some objectives in text; the rest are described from the contract code."""
        with self.lock:
            self.apply_code_places()
            out = []
            for c in sorted(self.contracts.values(), key=lambda c: -c.accepted_at):
                if not is_tracked(c):
                    continue
                self._tracking_no(c)          # contracts from before tracking numbers existed
                d = asdict(c)
                # The log often announces the drop-off before the pickup. Show them in the order you do
                # them: pickups first, drop-offs last (stable, so several of each keep their own order).
                d["objectives"].sort(key=lambda o: {"pickup": 0, "dropoff": 2}.get(o["kind"], 1))
                cargo = contract_cargo(c.code)
                d["subtitle"] = cargo
                for o in d["objectives"]:
                    if o["text"] in ("", "Objective"):
                        verb = {"pickup": "Pick up", "dropoff": "Deliver"}.get(o["kind"], "Go")
                        what = f" {cargo}" if cargo and o["kind"] in ("pickup", "dropoff") else ""
                        prep = {"pickup": "at", "dropoff": "to"}.get(o["kind"], "to")
                        where = o["location"] or (f"the marked spot {'on ' + o['marker']['body'] if o['marker'].get('body') else 'near ' + (o['marker'].get('lpoint') or o['marker'].get('near') or 'a Lagrange point')}{' (approximate)' if o['marker'].get('approx') else ''}" if o["marker"]
                                                   else "a spot the log didn't give")
                        o["label"] = f"{verb}{what} {prep} {where}"
                    else:
                        o["label"] = o["text"]
                self._objective_cargo(d["objectives"], cargo)
                d["tracking"] = self._tracking(c)
                d["collection"] = is_collection(c)
                # The game's own id for the contract (MissionId in Game.log), shown as its Job ID. Quantum's
                # parcel-style tracking number is only for contracts that move something (pickups and
                # drop-offs): "take out a gang leader" and other combat jobs have no package to track.
                d["job_id"] = c.id if re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", c.id or "") \
                    and c.id != ZERO_ID else ""
                if not d["tracking"] or is_combat(c):
                    d["tracking_no"] = ""
                for o in d["objectives"]:
                    o["need"] = need_item(o["text"])
                    rm = None if (o["location"] or o["marker"] or o["need"]) else roam_mining(o["text"])
                    if rm:
                        r = o.get("roam") or {}
                        o["free"] = {"kind": "mining", "on": rm["on"], "what": r.get("what"), "need": r.get("need"),
                                     "have": r.get("have") or 0, "how": r.get("how"), "options": r.get("options") or []}
                        o["found"] = "roam"
                        if r.get("what"):
                            o["label"] = f"Mine {r['what']}{' asteroids' if rm['on'] == 'asteroid' else ''}"
                out.append(d)
            return out

    @staticmethod
    def _objective_cargo(objs, fallback=""):
        """Each pickup and drop-off's cargo, {"scu", "what"} in o["cargo"] (None when the game gives no amount),
        and the amount added to a pickup's label so you know what to collect ("· 4 SCU of E'tam"). Drop-offs say
        it themselves ("Deliver 0/4 SCU of E'tam to ..."); pickups don't, but what you pick up is what you deliver:
        one pickup carries it all, several share it by the commodity they name."""
        drops = []
        for o in objs:
            o["cargo"] = None
            if o["kind"] != "dropoff" or need_item(o["text"]):
                continue
            m = re.search(r"(\d+)\s*/\s*(\d+)\s*SCU(?:\s+of\s+(.+?))?(?:\s+(?:to|at)\s+|$)", o["text"] or "")
            if m:
                o["cargo"] = {"scu": int(m.group(2)), "what": (m.group(3) or fallback or "cargo").strip()}
                drops.append(o["cargo"])
        picks = [o for o in objs if o["kind"] == "pickup" and not need_item(o["text"])]
        for o in picks:
            t = o["text"] or ""
            m = re.search(r"(\d+)\s*SCU(?:\s+of\s+(.+?))?(?:\s+(?:from|at)\s+|$)", t)
            if m:
                o["cargo"] = {"scu": int(m.group(1)), "what": (m.group(2) or fallback or "cargo").strip()}
                continue
            if not drops:
                continue
            named = [d for d in drops if d["what"].lower() in t.lower()]
            if named:
                sharing = [p for p in picks if named[0]["what"].lower() in (p["text"] or "").lower()]
                total = sum(d["scu"] for d in drops if d["what"] == named[0]["what"])
                if len(sharing) == 1:
                    o["cargo"] = {"scu": total, "what": named[0]["what"]}
            elif len(picks) == 1:
                whats = list(dict.fromkeys(d["what"] for d in drops))
                o["cargo"] = {"scu": sum(d["scu"] for d in drops), "what": whats[0] if len(whats) == 1 else "mixed cargo"}
            if o["cargo"] and "SCU" not in o["label"]:
                o["label"] = f"{o['label']} · {o['cargo']['scu']} SCU of {o['cargo']['what']}"

    def _tracking(self, c: Contract):
        """Delivery progress: 0 accepted, 1 collected, 2 out for delivery, 3 delivered."""
        picks = [o for o in c.objectives if o.kind == "pickup"]
        drops = [o for o in c.objectives if o.kind == "dropoff"]
        if not picks and not drops:
            return None
        now = time.time()
        picked = [o for o in picks if o.status == "done"]
        dropped = [o for o in drops if o.status == "done"]
        collection = is_collection(c)
        collected_at = None
        if picks and len(picked) == len(picks) and (not collection or len(picks) >= len(drops)):
            collected_at = max((o.done_at or c.updated_at) for o in picked)
        elif not picks and not collection:
            collected_at = c.accepted_at
        elif collection and dropped:          # handing items in: you had them
            collected_at = min(o.done_at or c.updated_at for o in dropped)
        departed_at = c.departed_at
        if collected_at and not departed_at and c.status != "active":
            departed_at = c.closed_at or collected_at          # finished: it went out at some point
        if c.status == "complete":
            stage = 3
        elif collected_at:
            stage = 2 if departed_at else 1
        else:
            stage = 0
        last_drop = max((o.done_at or 0) for o in dropped) if dropped else None
        # Cargo: "Deliver 0/12 SCU of Aluminum to ..." gives the amount per commodity. Pickup objectives
        # don't state it, but what you pick up is what you have to deliver.
        cargo = {}
        for o in drops:
            n = need_item(o.text)
            if n:                                  # collection item: count, not SCU
                k = cargo.setdefault(n[2], [0, 0])
                k[0] += n[1] if o.status == "done" or c.status == "complete" else n[0]
                k[1] += n[1]
                continue
            m = re.search(r"(\d+)\s*/\s*(\d+)\s*SCU of (.+?) to ", o.text or "")
            if m:
                k = cargo.setdefault(m.group(3).strip(), [0, 0])
                k[0] += int(m.group(2)) if o.status == "done" or c.status == "complete" else int(m.group(1))
                k[1] += int(m.group(2))
        return {"stage": stage, "collection": collection, "departed_how": c.departed_how if departed_at else "", "cancelled": c.status in ("failed", "abandoned"), "status": c.status,
                "times": [c.accepted_at, collected_at, departed_at, c.closed_at if c.status == "complete" else None],
                "picked": len(picked), "pickups": len(picks), "dropoffs": len(drops),
                "delivered": len(dropped), "last_drop": last_drop,
                "cargo": [{"what": k, "done": v[0], "total": v[1]} for k, v in cargo.items()],
                "scu_total": sum(v[1] for v in cargo.values()),
                "drops": [{"id": o.id, "where": o.location or (o.marker and (f"Marker on {o.marker['body']}" if o.marker.get('body') else f"Marker near {o.marker.get('lpoint') or o.marker.get('near') or 'a Lagrange point'}")),
                           "status": o.status, "at": o.done_at, "scu": scu_progress(o.text)} for o in drops]}

    def mark_collected(self, cid, oid):
        """The player says they collected the cargo (the game didn't log it). Same as the game's
        "Objective Complete" for that pickup; if the game reports it later, nothing changes."""
        with self.lock:
            c = self.contracts.get(cid)
            if not c or c.status != "active":
                return False
            todo = [o for o in c.objectives if o.kind == "pickup" and o.status == "active"
                    and (oid is None or o.id == oid)]           # no oid: every open pickup
            for o in todo:
                o.manual = True
                self._set_status(c, o, "done", time.time(), manual=True)
            if todo:
                self._changed()
            return bool(todo)

    def set_item_source(self, cid, oid, place):
        """Where you'll get an item for a collection contract: adds (or moves, or with place=None
        removes) a pickup step for it, which then shows up in routes like any pickup."""
        with self.lock:
            c = self.contracts.get(cid)
            o = next((o for o in c.objectives if o.id == oid), None) if c else None
            if not o or not need_item(o.text) or (place and place not in self.nav.locations):
                return False
            gid = o.id + BUY_SUFFIX
            g = next((g for g in c.objectives if g.id == gid), None)
            if not place:
                if g and g.status == "active":
                    c.objectives.remove(g)
            elif g:
                g.location, g.status, g.done_at, g.manual = place, "active", None, False
            else:
                c.objectives.append(Objective(gid, f"Get {need_item(o.text)[2]}", "active", "pickup", place,
                                              found="manual", item_for=o.id))
            self._changed()
            return True

    def set_turn_in(self, cid, place, how):
        with self.lock:
            c = self.contracts.get(cid)
            if not c or (c.turn_in == place and c.turn_in_how == how):
                return False
            c.turn_in, c.turn_in_how = place, how
            self._changed()
            return True

    def mark_departed(self, cid, ts, how="manual"):
        with self.lock:
            c = self.contracts.get(cid)
            if c and c.status == "active" and not c.departed_at:
                c.departed_at, c.departed_how = ts, how
                self._changed()
                return True
            return False

    def unmark_departed(self, cid):
        """Back to "Collected" (an "Out for delivery" set by mistake)."""
        with self.lock:
            c = self.contracts.get(cid)
            if c and c.status == "active" and c.departed_at:
                c.departed_at, c.departed_how = None, ""
                self._changed()
                return True
            return False

    def _collected(self, c):
        picks = [o for o in c.objectives if o.kind == "pickup"]
        return bool(picks) and all(o.status == "done" for o in picks)

    def _drop_targets(self, c):
        """Where an active contract's cargo goes: (places, bodies, systems) of its open drop-offs."""
        places, bodies, systems = set(), set(), set()
        for o in c.objectives:
            if o.kind != "dropoff" or o.status != "active":
                continue
            L = self.nav.locations.get(o.location) if o.location else None
            if L is not None:
                places.add(L.name)
                if L.body:
                    bodies.add(L.body)
                if L.system:
                    systems.add(L.system)
            if o.marker:
                if o.marker.get("body"):
                    bodies.add(o.marker["body"])
                if o.marker.get("near_place"):
                    places.add(o.marker["near_place"])
                if o.marker.get("system"):
                    systems.add(o.marker["system"])
        return places, bodies, systems

    def _route_set(self, place, ts):
        """You set an in-game route (quantum destination). For contracts with the cargo collected and not
        out yet: out for delivery if that destination is the drop-off, its planet or moon, or the gateway
        out of this system when the drop-off is in another one. A destination Quantum can't name yet
        counts too: picking a route after loading up means you're on your way."""
        changed = False
        L = self.nav.locations.get(place) if place else None
        here = self.where.get("system")
        for c in self.contracts.values():
            if c.status != "active" or c.departed_at or not self._collected(c):
                continue
            places, bodies, systems = self._drop_targets(c)
            if L is None and place in self.nav.bodies:
                ok = place in bodies
            elif L is None:
                ok = True
            else:
                ok = (L.name in places or (L.body and L.body in bodies)
                      or (L.category in ("jump", "station") and bool(systems) and here not in systems
                          and ("gateway" in L.name.lower() or "jump point" in L.name.lower())))
            if ok:
                c.departed_at, c.departed_how = ts, "route"
                changed = True
        return changed

    def set_roam(self, cid, oid, what=..., need=..., have=..., delta=None, how="manual", options=...):
        """A mining objective with no place (roam_mining): what to mine, how many the mobiGlas asks for, how many
        you've done (have, or delta to count one up or down). ... leaves a field as it is. -> the roam dict or None."""
        with self.lock:
            c = self.contracts.get(cid)
            o = next((o for o in c.objectives if o.id == oid), None) if c else None
            if not o or not roam_mining(o.text):
                return None
            r = dict(o.roam or {})
            if what is not ...:
                w = re.sub(r"\s+", " ", str(what or "")).strip()[:60]
                if w != r.get("what"):
                    r["what"], r["how"] = (w or None), (how if w else None)
            if options is not ...:
                r["options"] = [str(x)[:60] for x in (options or [])][:8]
            if need is not ...:
                try:
                    r["need"] = max(1, min(999, int(need))) if need not in (None, "") else None
                except (TypeError, ValueError):
                    pass
            if have is not ...:
                try:
                    r["have"] = max(0, min(999, int(have)))
                except (TypeError, ValueError):
                    pass
            if delta:
                r["have"] = max(0, min(999, int(r.get("have") or 0) + int(delta)))
            o.roam = {k: v for k, v in r.items() if v not in (None, [], "")} or None
            self._changed()
            return o.roam

    def set_objective_place(self, cid, oid, place):
        """The player tells us where an objective is. Also teaches the interior zone it sits in."""
        with self.lock:
            c = self.contracts.get(cid)
            o = next((o for o in c.objectives if o.id == oid), None) if c else None
            if not o or place not in self.nav.locations:
                return False
            o.location, o.found = place, "manual"
            if o.zone:
                self.zone_places[o.zone] = place
                self._propagate_zones()
            k = self._code_key(c, o)
            if k:                                  # the same kind of contract next time: same place
                self.code_places[k] = place
                self.apply_code_places()
            self._changed()
            return True

    # The game's id for a station's interior changes every session, so a place you set for a pickup "inside
    # a station" is also remembered by the contract's type and objective (its code, like
    # "HaulCargo_..._Stanton_..." and "pickup_0"). The next contract of that type with that objective in a
    # spot the log can't name gets the same place.
    def _generated_locations(self, line):
        """Remember the places the game picked for a contract type (newest wins), for pickups and drop-offs
        the log otherwise only puts "inside a station"."""
        m = RE_GEN_LOC.search(line)
        if not m:
            return False
        var, locs, code = m.group(1).lower(), m.group(2), m.group(3)
        names = [n.strip() for n, _ in RE_GEN_ONE.findall(locs)]
        if not names:
            return False
        kind = "pickup" if re.search(r"pick|source|origin|from|start", var) else \
            "dropoff" if re.search(r"drop|destination|deliver|to\b|end", var) else None
        if not kind:
            return False
        self.gen_places[f"{code}|{kind}"] = {"names": names[:8], "at": log_time(line) or time.time()}
        if len(self.gen_places) > 400:                   # keep the newest few hundred
            for k in sorted(self.gen_places, key=lambda k: self.gen_places[k]["at"])[:100]:
                self.gen_places.pop(k, None)
        return self.apply_code_places()

    def _generated_place(self, c, o):
        """The one place the game logged for this contract's pickup or drop-off, if it's on the map."""
        g = self.gen_places.get(f"{c.code}|{o.kind}") if c.code else None
        if not g or len(g["names"]) != 1:
            return None
        name = g["names"][0]
        if name in self.nav.locations:
            return name
        return self.matcher.match(name)

    @staticmethod
    def _code_key(c, o):
        if not c.code or not o.id or o.kind not in ("pickup", "dropoff"):
            return None
        oid = re.sub(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{12,}|_?\d+$", "", o.id.lower())
        code = re.sub(r"_?\d+$", "", c.code)
        return f"{code}|{oid}"

    def apply_code_places(self):
        """Fill in places you've set before for this type of contract. True if anything changed."""
        changed = False
        for c in self.contracts.values():
            if c.status != "active":
                continue
            for o in c.objectives:
                if o.status != "active" or o.location or (o.marker and not o.marker.get("approx")):
                    continue
                gen = self._generated_place(c, o)
                if gen:
                    o.location, o.found, changed = gen, "contract", True
                    continue
                place = self.code_places.get(self._code_key(c, o) or "")
                if place and place in self.nav.locations:
                    o.location, o.found, changed = place, "learned", True
        return changed

    def get(self, cid):
        with self.lock:
            return self.contracts.get(cid)

    def stop(self):
        self._stop.set()

    # -------------------------------------------------------------- helpers
    def _contract(self, mid, ts, name=None):
        c = self.contracts.get(mid)
        if c is None:
            c = Contract(mid, name or "Contract", "active", ts, ts)
            self.contracts[mid] = c
            self._tracking_no(c)
        return c

    def _where_you_are(self, cands):
        """Of several (contract, objective) pairs with the same text, the ones at the place you're at now:
        same planet or moon as their marker, else same system, else close to your last /showlocation."""
        here_body, here_sys = self.where.get("body"), self.where.get("system")
        ref = None
        try:
            ref = self.player_ref() if self.player_ref else None
        except Exception:
            ref = None

        def spot(o):
            m = o.marker or {}
            return m.get("body"), m.get("system") or (self.nav.locations[o.location].system
                                                       if o.location in self.nav.locations else None), m

        if ref and ref[0] is not None:
            near = []
            for c, o in cands:
                b, sy, m = spot(o)
                if m.get("pos") and not b and sy == ref[1] and not m.get("approx") \
                        and math.dist(m["pos"], ref[0]) < 200_000:
                    near.append((c, o))
            if len(near) == 1:
                return near
        for test in ((lambda b, sy: here_body and b == here_body), (lambda b, sy: here_sys and sy == here_sys)):
            hit = [(c, o) for c, o in cands if test(*spot(o)[:2])]
            if len(hit) == 1:
                return hit
        return cands

    def _place_from_coords(self, c, o, xyz=None):
        """Put an objective at coordinates written in its text (or the contract's, for a pickup or drop-off
        with nothing better): an exact spot, so you don't have to type where the contract sends you."""
        xyz = xyz or (c.coords if o.kind in ("pickup", "dropoff") and not o.location and
                      not (o.marker and not o.marker.get("approx")) else None)
        if not xyz or o.found == "manual":
            return False
        system = c.system or self.where.get("system") or self.nav.guess_system(tuple(xyz))
        near, nd = None, float("inf")             # what it's near, for its label: a planet or moon it's
        for b in self.nav.bodies.values():        # over, else the closest station, gateway or L-point
            if b.system == system and b.kind != "star":
                d = math.dist(b.center, xyz) - 3 * (b.om_radius_m or b.radius_m)
                if d < nd:
                    near, nd = b.name, d
        if nd > 0:
            for loc in self.nav.locations.values():
                if loc.system == system and loc.kind == "space" and loc.source == "db" and loc.pos is not None:
                    d = math.dist(loc.pos, xyz)
                    if d < nd:
                        near, nd = loc.name, d
        b = self.nav.body_near(tuple(xyz), system)
        if b is not None and b.rotation_period_h:
            # On (or over) a planet or moon: turn the point with it, taking the coordinates as of when the
            # contract was accepted
            o.marker = {"body": b.name, "system": system, "pos": list(b.to_local(tuple(xyz), c.accepted_at or time.time())),
                        "from_text": True, "approx": True}
            o.space = None
            o.location = self._match_location(o) if o.found != "manual" else o.location
            o.found = "coords"
            return True
        o.marker = {"body": None, "system": system, "pos": list(xyz), "near": near, "from_text": True}
        o.space = None
        best, bd = None, 5_000.0                    # a known station or platform right there
        for loc in self.nav.locations.values():
            if loc.kind == "space" and loc.system == system and loc.pos is not None and loc.source != "mission":
                d = math.dist(loc.pos, xyz)
                if d < bd:
                    best, bd = loc.name, d
        o.location, o.found = best, "coords"
        return True

    def _tracking_no(self, c):
        """Give a contract a tracking number like a parcel's, never one already in use."""
        if not c.tracking_no:
            used = {x.tracking_no for x in self.contracts.values()}
            while True:
                n = "1SC" + "".join(secrets.choice("0123456789") for _ in range(15))
                if n not in used:
                    c.tracking_no = n
                    break
        return c.tracking_no

    def _objective(self, c, oid, text=""):
        for o in c.objectives:
            if (oid and o.id == oid) or (not oid and text and objective_key(o.text) == objective_key(text)):
                return o
        return None

    def _body_by_internal(self, code):
        code = code.lower()
        for b in self.nav.bodies.values():
            if b.internal and b.internal.lower() == code:
                return b.name
        return None

    def _body_places(self, body):
        """Known places on a body (db, on the surface), grouped once per change of the map: placing log
        markers looks them up for every marker in every system, which made reading a long Game.log slow."""
        key = (len(self.nav.locations), id(self.nav.locations))
        if getattr(self, "_bp_key", None) != key:
            idx = {}
            for loc in self.nav.locations.values():
                if loc.kind == "surface" and loc.source == "db" and loc.pos is not None and loc.body:
                    idx.setdefault(loc.body, []).append(loc)
            self._bp, self._bp_key = idx, key
        return self._bp.get(body, ())

    def _nearest_place(self, body, pos):
        """(name, distance) of the closest known place on a body, preferring ones with a quantum marker
        when two are about as close. (None, inf) if the body has none."""
        best, bd = None, float("inf")
        for loc in self._body_places(body):
            d = math.dist(loc.pos, pos) - (500 if loc.qt else 0)
            if d < bd:
                best, bd = loc, d
        return (best.name, math.dist(best.pos, pos)) if best else (None, float("inf"))

    def _nearest_place_dist(self, body, pos):
        return min((math.dist(loc.pos, pos) for loc in self._body_places(body)), default=float("inf"))

    def _resolve_body(self, zone, pos, text, system, code=""):
        """Which planet/moon a marker's zone-local position belongs to.

        Several bodies can fit the same distance from their centre (Hurston and microTech are both
        exactly 1,000 km), so the evidence is weighed in this order:
          1. the marker sits on a known place on that body (pickups and drop-offs almost always do)
          2. the contract's code names the body (e.g. HaulCargo_..._Stanton4_... is microTech)
          3. the objective text names the body
          4. it's the body the log last put you on
        """
        if zone in self.zone_bodies:
            return self.zone_bodies[zone]
        r = math.sqrt(sum(v * v for v in pos))
        if r < 20_000:
            return None  # inside a building or hangar zone: not placeable on the map
        cands = []
        for b in self.nav.bodies.values():
            if b.kind == "star" or b.radius_m <= 0 or (system and b.system != system):
                continue
            zone_r = 3 * b.om_radius_m if b.om_radius_m else 1.6 * b.radius_m
            if b.radius_m * 0.97 - 5_000 <= r <= zone_r:
                cands.append(b)
        if not cands:
            return None
        low = _norm(text)
        code_bodies = {self._body_by_internal(m) for m in re.findall(r"(?i)(?:stanton|pyro|nyx)\d+[a-z]?", code or "")}
        near = {b.name: self._nearest_place_dist(b.name, pos) for b in cands} if len(cands) > 1 else {}
        cands.sort(key=lambda b: (
            near.get(b.name, 0) > 3_000,                  # a known place right under the marker
            b.name not in code_bodies,                    # named by the contract code
            _norm(b.name) not in low,                     # named in the objective text
            b.name != self.where.get("body"),             # where the log last put you
            abs(r - b.radius_m)))
        best = cands[0]
        decisive = (len(cands) == 1 or near.get(best.name, 0) <= 3_000 or best.name in code_bodies
                    or abs(cands[0].radius_m - cands[1].radius_m) > 20_000 or _norm(best.name) in low)
        if decisive:
            self.zone_bodies[zone] = best.name
        return best.name

    def _lpoint_station(self, pos, system):
        """Rest stops are logged relative to their Lagrange point, not a planet. If center+pos lands on a
        known station (within 5 km) at some L-point, return (lpoint, station, global position)."""
        key = (len(self.nav.locations), id(self.nav.locations))
        if getattr(self, "_lp_key", None) != key:          # L-points and stations, sorted once per map change
            lps = [l for l in self.nav.locations.values() if l.category == "lpoint" and l.pos is not None]
            sts = {}
            for st in self.nav.locations.values():
                if st.kind == "space" and st.category != "lpoint" and st.source == "db" and st.pos is not None:
                    sts.setdefault(st.system, []).append(st)
            self._lp_cache, self._lp_key = (lps, sts), key
        lps, sts = self._lp_cache
        r = math.sqrt(sum(v * v for v in pos))
        best = None
        for lp in lps:
            if system and lp.system != system:
                continue
            g = [lp.pos[i] + pos[i] for i in range(3)]
            for st in sts.get(lp.system, ()):
                if abs(math.dist(st.pos, lp.pos) - r) > 5_000:     # can't be within 5 km of the marker
                    continue
                d = math.dist(st.pos, g)
                if d < 5_000 and (best is None or d < best[3]):
                    best = (lp.name, st.name, g, d)
        return best[:3] if best else None

    def _any_body_has_place(self, pos, system):
        """Is there a known place right under this marker on some planet/moon of a fitting size?"""
        r = math.sqrt(sum(v * v for v in pos))
        for b in self.nav.bodies.values():
            if b.kind == "star" or b.radius_m <= 0 or (system and b.system != system):
                continue
            if b.radius_m * 0.97 - 5_000 <= r <= (3 * b.om_radius_m if b.om_radius_m else 1.6 * b.radius_m):
                if self._nearest_place_dist(b.name, pos) <= 3_000:
                    return True
        return False

    def _space_marker(self, zone, pos, system):
        """Marker in a Lagrange-point zone -> {"body": None, "lpoint", "system", "pos": global}."""
        hit = self._lpoint_station(pos, system)
        if not hit:
            return None
        lp, station, g = hit
        self.zone_bodies[zone] = "@" + lp
        return {"body": None, "lpoint": lp, "system": self.nav.locations[lp].system, "pos": g}, station

    # ------------------------------------------------------------ markers out in open space
    # Some missions (Gilly's Pilot School, some combat and salvage jobs) put their marker at a random
    # spot in space. The log gives that spot only relative to its zone (zoneHostId), and for these the
    # zone is a small local one around where the mission was set up, whose own position isn't logged.
    # Quantum places the marker relative to the known space place (station, Lagrange point, gateway)
    # closest to you when the marker was created: usually that's the zone it was spawned in. It's marked
    # approximate, and recomputed if a /showlocation arrives later than the marker (logs read on startup).
    FREE_MARKER_REACH = 2.0e9      # the frame must be within 2 Gm of you to be believed

    def _reference(self, system, ts):
        """Where you were around time ts: your /showlocation if it's recent, else the place the log puts
        you at. (global pos, system) or None."""
        ref = self.player_ref() if self.player_ref else None
        if ref and ref[0] is not None and (not system or ref[1] == system) and abs((ref[2] or 0) - ts) < 1800:
            return ref[0], ref[1], "reading"
        code = self.where.get("code") or ""
        try:
            place = self.place_for_code(code) if code else None
        except Exception:
            place = None
        L = self.nav.locations.get(place) if place else None
        if L is not None and L.pos is not None and (not system or L.system == system):
            return self.nav.global_pos(L, ts), L.system, "log"
        return None

    def _free_marker(self, o, zone, offset, system, ts):
        """Place an open-space marker; True if it could be placed."""
        if o.marker and o.marker.get("from_text"):
            return True                                # the contract gave its exact coordinates: keep those
        beacon = (o.space or {}).get("beacon") if (o.space or {}).get("zone") == zone else None
        o.space = {"zone": zone, "offset": list(offset), "system": system, "at": ts, **({"beacon": beacon} if beacon else {})}
        if beacon:
            return False                               # a far-off mission area (_navpoint): no guess near you
        ref = self._reference(system, ts)
        if not ref:
            return False
        rpos, rsys, how = ref
        best, bd = None, self.FREE_MARKER_REACH
        for loc in self.nav.locations.values():
            # stations in orbit are stored on their planet, so "space or a station" rather than kind alone
            if loc.source != "db" or loc.pos is None or loc.system != rsys or \
                    not (loc.kind == "space" or loc.category in ("station", "lpoint", "jump")):
                continue
            try:
                lp = self.nav.global_pos(loc, ts)
            except Exception:
                continue
            d = math.dist(lp, rpos)
            if d < bd:
                best, bd, bpos = loc, d, lp
        if best is None:
            return False
        g = [bpos[i] + offset[i] for i in range(3)]
        o.marker = {"body": None, "near": best.name, "system": best.system, "pos": g, "approx": True, "ref": how}
        if o.found != "manual":
            o.location, o.found = None, "space"
        return True

    def resolve_free_markers(self):
        """Markers in open space that couldn't be placed yet (no position for you then): try again."""
        changed = False
        with self.lock:
            for c in self.contracts.values():
                if c.status != "active":
                    continue
                for o in c.objectives:
                    sp = o.space
                    if not sp or o.status != "active" or o.found == "manual":
                        continue
                    if o.marker and (not o.marker.get("approx") or o.marker.get("ref") == "reading"):
                        continue                  # placed from a reading already (or not a free marker)
                    old = dict(o.marker) if o.marker else None
                    if self._free_marker(o, sp["zone"], sp["offset"], sp.get("system"), sp["at"]) and o.marker != old:
                        changed = True
            if changed:
                self._changed()
        return changed

    def recheck_markers(self):
        """Fix markers placed on the wrong same-size body by an older version: if the marker lands on
        a known place on another body of the same radius, move it there."""
        changed = False
        for c in self.contracts.values():
            for o in c.objectives:
                m = o.marker
                if not m or m.get("body") not in self.nav.bodies:
                    continue
                if self._nearest_place_dist(m["body"], m["pos"]) <= 3_000:
                    continue
                sp = self._space_marker("recheck", m["pos"], m["system"])
                if sp:
                    o.marker = sp[0]
                    if o.found != "manual":
                        o.location, o.found = sp[1], "marker"
                    changed = True
                    continue
                # Another body (in any system: interstellar contracts end in another one) with a known
                # place right under the marker is where it really is.
                r = math.sqrt(sum(v * v for v in m["pos"]))
                fits = [b for b in self.nav.bodies.values() if b.name != m["body"] and b.kind != "star" and b.radius_m > 0
                        and b.radius_m * 0.97 - 5_000 <= r <= (3 * b.om_radius_m if b.om_radius_m else 1.6 * b.radius_m)]
                hit = min(((self._nearest_place_dist(b.name, m["pos"]), b) for b in fits), default=None, key=lambda x: x[0])
                if hit and hit[0] <= 3_000:
                    m["body"], m["system"] = hit[1].name, hit[1].system
                    m.pop("near_place", None), m.pop("near_km", None)
                    if o.found != "manual":
                        o.location = self._match_location(o)
                        o.found = "marker" if o.location else ""
                    changed = True
                    continue
                if not o.location and not m.get("near_place"):
                    near, d = self._nearest_place(m["body"], m["pos"])
                    if near and d <= 60_000:
                        m["near_place"], m["near_km"] = near, round(d / 1000, 1)
                        changed = True
        return changed

    LEO = {"HUR": "Everus Harbor", "CRU": "Seraphim Station", "ARC": "Baijini Point", "MIC": "Port Tressler"}

    @staticmethod
    def jump_station(code):
        """'RR_JP_PyroStanton' -> ("Pyro", "Stanton Gateway Station (Pyro)"): the system you're in and the
        gateway station's name in Quantum. None for any other code."""
        m = RE_JP_CODE.match(code or "")
        if not m:
            return None
        here, there = gate_pair(m.group(1), m.group(2))
        name = f"{there} Gateway Station" + ("" if here == "Stanton" else f" ({here})")
        return here, name

    @staticmethod
    def gate_to(name):
        """'Nyx Gateway Station (Pyro)' -> 'Nyx': where a gateway station or Gateway leads."""
        m = re.match(r"(Stanton|Pyro|Nyx|Terra) Gateway", name or "", re.I)
        return m.group(1).capitalize() if m else None

    def gate_of_name(self, name):
        """A gateway station or Gateway in the map -> (the system it's in, its name). None for anything else."""
        L = self.nav.locations.get(name)
        if not L or not self.gate_to(name):
            return None
        return L.system, name

    def system_of_start(self, start, ts):
        """System of a quantum route's projected start ("Bloom", "Stanton Gateway", "Ruin Station"):
        that's where you are right now. A Gateway is named after the system it leads to, so "Stanton
        Gateway" means Pyro or Nyx: the wormhole you just came through (or the planets the game has
        loaded) says which. None if unsure."""
        if not start:
            return None
        if start in self.nav.bodies:
            return self.nav.bodies[start].system
        m = re.fullmatch(r"(Stanton|Pyro|Nyx|Terra) Gateway(?: Station)?", start.strip(), re.I)
        if m:
            to = m.group(1).capitalize()
            cands = [s for s in ("Stanton", "Pyro", "Nyx") if s != to]
            t = self.tunnel or {}
            if t and to in t["pair"] and 0 <= ts - t["at"] < 3600:
                other = [s for s in t["pair"] if s != to]
                if other and other[0] in cands:
                    return other[0]
            # The gateway station you were last at, in the system this Gateway leads back to: you went
            # through its wormhole, so you're in the system it leads to. Pyro has two Gateways out
            # (Stanton and Nyx), and both the far ends are called "Pyro Gateway", so without this a jump
            # from Pyro to Nyx could be put in Stanton (whose planets the game may still have loaded).
            g = self.last_gate or {}
            if g and g.get("in") == to and g.get("to") in cands and 0 <= ts - g["at"] < 7200:
                return g["to"]
            here = self.where.get("system")
            # You're at a gateway station the log named (RR_JP_NyxCastra: in Nyx) in one of the two systems: that's
            # where you are. Without this, Nyx's "Stanton Gateway" was put in Pyro from the planets the game had loaded.
            wc = str(self.where.get("code") or "")
            if here in cands and wc.startswith("RR_JP_") and 0 <= ts - (self.where.get("at") or 0) < 3600:
                return here
            loaded = [s for s in cands if s in (self.phys_systems or [])]
            # Not when you were just in the system this Gateway leads to: right after a wormhole the
            # old system's planets can still be listed, and the new one's not yet.
            if len(loaded) == 1 and here != to:
                return loaded[0]
            return here if here in cands else None
        if start in self.nav.locations:
            return self.nav.locations[start].system
        return self.system_of_name(start)

    def place_for_code(self, code: str, body: str | None = None):
        """Game location code -> database place. Handles station codes like RR_MIC_LEO (Port Tressler)
        and RR_CRU_L1 (the CRU-L1 rest stop), then falls back to matching words in the name."""
        if (code or "").startswith("PLACE:"):
            name = code[6:]
            return name if name in self.nav.locations else None
        if (code or "").startswith(("ACTIVITY:", "HANGAR:", "QTSTART:", "TUNNEL:")):  # only the system is known
            return None
        if name := onyx_name(code):                    # Stanton1a_ASD_Delve_Facility_008 -> Onyx Facility S1A8
            return name if name in self.nav.locations else None
        jp = self.jump_station(code)
        if jp:
            return jp[1] if jp[1] in self.nav.locations else None
        m = re.fullmatch(r"(?i)RR_([A-Z]{3})_(LEO|L\d)(?:_\w+)?", code or "")
        if m and m.group(2).upper() != "LEO":
            m = None                                   # Lagrange points: below, whatever the spelling
        lp = RE_LP_CODE.search(code or "")
        if lp:
            pre = (lp.group(1) if not lp.group(2) else LP_PREFIX[lp.group(2)]).upper()
            tag = f"{pre}-{lp.group(3).upper()}".lower()
            return next((n for n, l in self.nav.locations.items() if l.source == "db" and n.lower().startswith(tag + " ")
                         and l.category != "lpoint" and "station" in n.lower()), None)
        if m:
            m = re.fullmatch(r"RR_([A-Z]{3})_(LEO|L\d)", f"RR_{m.group(1).upper()}_{m.group(2).upper()}")
        if m:
            if m.group(2) == "LEO":
                name = self.LEO.get(m.group(1))
                return name if name in self.nav.locations else None
            tag = f"{m.group(1)}-{m.group(2)}".lower()
            return next((n for n, l in self.nav.locations.items() if l.source == "db" and tag in n.lower()
                         and l.category != "lpoint" and "station" in n.lower()), None)
        if RE_DYNAMIC_DEST.match(code or ""):
            return None
        return self._place_for_words(code, body)

    def _place_for_words(self, code: str, body: str | None = None):
        """'Stanton4_DistributionCentre_SakuraSun_Goldenrod' or 'ATC_DataManager_Port_Lawful_s4_dc_cvlx_s4dc05'
        -> the database place those words point at (None if it's not clear)."""
        code = re.sub(r"^ATC_DataManager_Port_", "", code)
        code = re.sub(r"-\d+$", "", code)
        parts = code.split("_")
        system = None
        if parts and re.fullmatch(r"(?i)(stanton|pyro|nyx)\d*[a-z]?", parts[0]):
            body = body or self._body_by_internal(parts[0])
            system = re.match(r"(?i)stanton|pyro|nyx", parts[0]).group(0).capitalize()
            parts = parts[1:]
        # A code that doesn't name its system: only places in the system you're in. Matching across systems
        # once put a Pyro marker at Sky Point in Nyx and moved the map there.
        system = system or (self.where or {}).get("system")
        toks = [t.lower() for p in parts for t in re.split(r"(?<=[a-z])(?=[A-Z])|-", p)]
        toks += [p.lower() for p in parts]                     # also whole words: "goldenrod", "s4dc05"
        toks = {t for t in toks if len(t) >= 4 and t not in GENERIC_TOKENS}
        if not toks:
            return None
        scores = []
        for loc in self.nav.locations.values():
            if loc.source != "db" or (body and loc.body != body) or (system and loc.system and loc.system != system):
                continue
            name = _compact(loc.name)
            sc = sum(len(t) for t in toks if t in name)
            if sc:
                scores.append((sc, -len(name), loc.name))
        if not scores:
            return None
        scores.sort(reverse=True)
        if len(scores) > 1 and scores[1][0] == scores[0][0] and scores[1][1] == scores[0][1]:
            return None  # a tie: not sure enough
        return scores[0][2] if scores[0][0] >= 5 else None

    def station_of(self, place):
        """A place -> the space station it is or holds: a Lagrange point gives its rest stop ("ARC-L2" -> "ARC-L2
        Lively Pathway Station"), a station or gateway station itself. None for anything else."""
        L = self.nav.locations.get(place or "")
        if L is None or L.kind != "space":
            return None
        if L.category == "lpoint":
            return next((n for n, l in self.nav.locations.items() if n.startswith(place + " ") and l.source == "db"
                         and l.category != "lpoint" and "station" in n.lower()), None)
        if L.category == "jump":
            # a jump to a Gateway ends at its station, a short hop from the wormhole: "Pyro Gateway (Nyx)" -> "Pyro
            # Gateway Station (Nyx)"
            st = re.sub(r"\bGateway\b", "Gateway Station", place, count=1)
            S = self.nav.locations.get(st)
            if S is not None and S.pos is not None and L.pos is not None and math.dist(S.pos, L.pos) < 500_000:
                return st
            return None
        return place if "station" in place.lower() or L.category == "station" else None

    def _station_here(self, ts):
        """The station you're at, from the jump that just ended there or your latest /showlocation (within 50 km).
        None when neither says so."""
        q = self.qt or {}
        if q.get("arrived") and 0 <= ts - q["arrived"] <= 900:
            st = self.station_of(q.get("place"))
            if st:
                return st
        ref = self.player_ref() if self.player_ref else None
        if ref and ref[0] is not None and abs((ref[2] or 0) - ts) < 900:
            best, bd = None, 50_000.0
            for n, L in self.nav.locations.items():
                if L.kind == "space" and L.source == "db" and L.pos is not None and L.system == ref[1] \
                        and L.category not in ("lpoint", "jump") and "station" in n.lower():
                    d = math.dist(self.nav.global_pos(L, ref[2] or ts), ref[0])
                    if d < bd:
                        best, bd = n, d
            return best
        return None

    def _generic_atc(self, eid, ts):
        """A station's traffic control with no place in its name (see RE_ATC_GENERIC): the station you're at.
        Its id lets contract markers inside the station find it (_zone_place), and the log now puts you there
        (location clock, auto-arrive at a route stop)."""
        place = self._station_here(ts)
        if not place:
            return False
        self.atc[eid] = "PLACE:" + place
        sysname = self.nav.locations[place].system
        if (self.where or {}).get("code") != "PLACE:" + place:
            self.where = {"code": "PLACE:" + place, "system": sysname or (self.where or {}).get("system"),
                          "body": None, "at": ts}
        self._learn_after_jump(place, ts, "station traffic control")
        self._propagate_zones()
        return True

    def _zone_place(self, zone):
        if zone in self.zone_places:
            return self.zone_places[zone], "zone"
        # Station/building traffic control is spawned right next to the zone it serves.
        z = int(zone)
        near = min(self.atc, key=lambda i: abs(i - z), default=None)
        if near is not None and abs(near - z) <= 600:
            place = self.place_for_code(self.atc[near])
            if place:
                self.zone_places[zone] = place
                return place, "station"
        return None, ""

    # The game draws one marker per spot. When a contract has several pickups at the same place, only the
    # first gets a <CreateMarker> line; the others have no position in the log at all. If every pickup that
    # does have a spot of its own shares that one spot, the unmarked ones are there too: a pickup somewhere
    # else would have had a marker of its own.
    def _share_pickup_spots(self, c):
        picks = [o for o in c.objectives if o.kind == "pickup"]
        own = [o for o in picks if o.found != "sibling" and (o.marker or o.location or o.zone or o.space)]
        spots = {(o.zone, o.location, tuple((o.marker or {}).get("pos") or ())) for o in own}
        if len(spots) != 1:
            return False
        src, changed = own[0], False
        for o in picks:
            if o.status == "active" and not (o.marker or o.location or o.zone or o.space):
                o.marker = dict(src.marker) if src.marker else None
                o.zone, o.location, o.found = src.zone, src.location, "sibling"
                changed = True
        return changed

    def _propagate_zones(self):
        changed = False
        for c in self.contracts.values():
            for o in c.objectives:
                if o.zone and not o.location:
                    place, how = self._zone_place(o.zone)
                    if place:
                        o.location, o.found, changed = place, how, True
        return changed

    def _set_status(self, c, o, status, ts, manual=False):
        o.status = status
        c.updated_at = ts
        if status != "done":
            return
        o.done_at = ts
        for g in c.objectives:            # handed the item in: its "get it" step is done too
            if g.item_for == o.id and g.status == "active":
                g.status, g.done_at = "done", ts
        if not manual and o.marker and o.marker.get("body") and o.kind in ("pickup", "dropoff"):
            # You complete a pickup/drop-off standing at its marker: an exact, known spot for calibration.
            self.marker_hits = (self.marker_hits + [{"t": ts, "body": o.marker["body"], "pos": o.marker["pos"],
                                                     "name": o.location or f"{o.kind} marker", "used": False}])[-10:]
        if o.kind == "pickup":
            c.pickup_code = self.where.get("code", "") or "collected"
            # Where were we when we collected? That's the pickup, if the log didn't say.
            if not o.location and self.where.get("at") and abs(ts - self.where["at"]) < 1800:
                place = self.place_for_code(self.where["code"])
                if place:
                    o.location, o.found = place, "visited"
                    if o.zone:
                        self.zone_places[o.zone] = place
                        self._propagate_zones()

    def _match_location(self, o: Objective):
        if o.marker and o.marker.get("body") is None:
            best, bd = None, 5_000.0
            for loc in self.nav.locations.values():
                if loc.kind == "space" and loc.category != "lpoint" and loc.source != "mission":
                    d = math.dist(loc.pos, o.marker["pos"])
                    if d < bd:
                        best, bd = loc.name, d
            return best or self.matcher.match(o.text)
        if o.marker:
            best, bd = None, 3_000.0   # a known place within 3 km of the marker
            for loc in self.nav.locations.values():
                if loc.body == o.marker["body"] and loc.kind == "surface" and loc.source != "mission":
                    d = math.dist(loc.pos, o.marker["pos"])
                    if d < bd:
                        best, bd = loc.name, d
            if best:
                return best
        return self.matcher.match(o.text)

    # -------------------------------------------------------------- parsing
    TERMINAL_MARKS = ("Freight Inventory Grid", "FreightElevatorKiosk", "FreightElevatorUIProvider", "SoftLock_Terminal")

    def feed(self, line: str) -> bool:
        """Process one log line. Returns True if contracts changed."""
        if "Freight" in line or "SoftLock_Terminal" in line:
            if any(k in line for k in self.TERMINAL_MARKS):
                self.terminal_at = log_time(line) or time.time()
        if self._pending is not None:
            if "Added notification" in line:          # a new one started: flush the old
                full, self._pending = self._pending, None
                changed = self._notification(full)
                return self.feed(line) or changed
            self._pending += line
            if "MissionId:" in line or self._pending.count("\n") > 6:
                full, self._pending = self._pending, None
                return self._notification(full)
            return False
        if "Added notification" in line:
            if "MissionId:" not in line and "to queue" not in line:
                self._pending = line          # text wrapped onto the next lines
                return False
            return self._notification(line)
        # The build is read again at the top of every new log: a game update (4.10.1 -> 4.10.2) brings a new
        # build number, and that's how Quantum knows the game changed (planet alignment starts over, and so
        # on). Before, the first build ever seen was kept for good, so an update went unnoticed.
        # In the game world or not: <Join PU> when you load in, the main menu ("Frontend") when you leave it
        if "SShopCommodity" in line or "Refinery" in line:
            self._sale_line(line)                     # a sale at a terminal (Jobs); the line goes on to the others
        if "<Join PU>" in line or ('gamerules="SC_Default"' in line and not self.in_pu):
            self.in_pu, self.pu_at = True, log_time(line) or time.time()
            # You're loading in: where the log last had you (last session, or before you went back to the menu) isn't
            # where you'll spawn. Kept, it showed the last place it named as "you're here" whenever the spawn's own
            # location id wasn't known. The system stays as a hint until the log or a reading says otherwise.
            self.where = {"system": self.where["system"]} if (self.where or {}).get("system") else {}
            self.cur = {}
        if "shard[" in line and (m := RE_SHARD.search(line)):
            reg = shard_region(m.group(1))
            if reg:
                self.region = (reg, m.group(1), log_time(line) or time.time())
        elif "Requesting game mode Frontend" in line:
            self.in_pu = False
        if "OnClientSpawned] Spawned!" in line and self.in_pu:
            self.spawned_at = log_time(line) or time.time()
        if "CSystem::Quit" in line or "<SystemQuit>" in line or "[FastShutdown]" in line:
            self.quit_at = time.time()          # the game is shutting down: don't wait for the process to go
        # The game's own telemetry server (game/telemetry.py): whether this game session started it. Settings uses
        # it to say which side is the problem when Quantum gets no data.
        if "Log started on" in line:
            self.tel_log = {"server": False, "cfg": False, "at": log_time(line) or time.time(), "addr": None, "clients": 0}
        elif "GameTelemetryService" in line and "registered" in line:
            self.tel_log = {**(getattr(self, "tel_log", None) or {}), "server": True}
        elif "Local services server is running on" in line:
            m = re.search(r"running on\s+([0-9.:\[\]a-fA-F]+)", line)
            self.tel_log = {**(getattr(self, "tel_log", None) or {}), "server": True, "addr": m.group(1) if m else None}
        elif "server.game.telemetry.enabled" in line and ("User CFG" in line or "=true" in line.replace(" ", "")):
            self.tel_log = {**(getattr(self, "tel_log", None) or {}), "cfg": True}
        elif "Client connected" in line and getattr(self, "tel_log", None):
            self.tel_log["clients"] = self.tel_log.get("clients", 0) + 1
        if "OpenLoadingScreen] Started" in line:
            self.loading = True
        elif self.loading and line.find("Loading screen for") >= 0 and "closed" in line:
            self.loading = False
        if not self._build_read and "Build(" in line:
            m = re.search(r"Build\((\d+)\)", line)
            if m:
                self.build, self._build_read, self.build_log = m.group(1), True, self.log_path
        if not self.branch and "sc-alpha-" in line:
            m = re.search(r"sc-alpha-(\d+\.\d+(?:\.\d+)?)", line)
            if m:
                self.branch = m.group(1)
        if "<GenerateLocationProperty>" in line:
            return self._generated_locations(line)
        if "Paired with NavPoint" in line:
            return self._navpoint(line)
        if "objective marker" in line:
            return self._marker(line)
        if "PHYSICS INSTANCE STATS" in line or (self._phys is not None and "planet cells:" in line):
            return self._physics_stats(line)
        if ("LoadingPlatformManager_" in line or "LandingArea_" in line) and (m := RE_HANGAR_SYS.search(line)):
            return self._system_seen(m.group(1).capitalize(), log_time(line) or time.time(), "HANGAR:" + m.group(0))
        if "OOC_JumpPoint_" in line and (m := RE_TUNNEL.search(line)):
            pair = gate_pair(*m.groups())
            self.tunnel = {"pair": pair, "at": log_time(line) or time.time()}
            return False
        if "STATE_CURRENT" in line and (m := RE_CHARACTER.search(line)):
            self.player_geid, self.player_name = m.group(1), m.group(2)
            return False
        if "DoEstablishCommunicationCommon" in line and (m := RE_COMMS_ATC.search(line)):
            self.atc[int(m.group(3))] = m.group(2)
            if not self.player_name or m.group(1) == self.player_name:
                label = atc_label(m.group(2))
                if label:
                    return self._activity(f"Talking to {label} traffic control", line)
            return False
        if "SetVehicleSpawnedInformations" in line and (m := RE_VEH_READY.search(line)):
            label = atc_label(self.atc.get(int(m.group(1)), "")) if m.group(1) != "0" else None
            return self._activity(f"Vehicle delivered to {m.group(2)}" + (f", {label}" if label else ""), line,
                                  place=m.group(2))
        if "ClearDriver: Local client" in line and (m := RE_CLEAR_DRIVER.search(line)):
            if not self.player_geid or m.group(1) == self.player_geid:
                self.vehicle = {"name": vehicle_name(m.group(2)), "aboard": True, "seat": False, "at": log_time(line) or time.time()}
                return True
        if "shopName[SCShop_" in line and (m := RE_SHOP.search(line)):
            if not self.player_geid or m.group(1) == self.player_geid:
                shop, where, item = spaced(m.group(2)), spaced(m.group(3)), m.group(4)
                verb = "Rented" if "Rental" in line else "Bought" if "Buy" in line or "Purchase" in line else None
                text = f"{verb} a {vehicle_name(item)} at {shop}, {where}" if verb and item else f"At {shop}, {where}"
                if verb == "Bought" and item:          # for the shopping list: ticks the item off
                    self.purchase_n += 1
                    q = RE_SHOP_QTY.search(line)
                    self.purchases = (self.purchases + [{"item": item, "shop": shop, "where": where,
                                                         "qty": max(1, int(q.group(1))) if q else 1,
                                                         "at": log_time(line) or time.time(), "n": self.purchase_n}])[-50:]
                return self._activity(text, line, place=where)
        if "_ShipATCDataManager_" in line and (m := RE_SHIP_ATC.search(line)):
            return self._contact(m.group(1), m.group(2), log_time(line) or time.time())
        if "ATC_DataManager_Port_" in line:
            for name, eid in RE_ATC.findall(line):
                self.atc[int(eid)] = name
            return self._propagate_zones()
        if "ATC_DataManager-" in line and (m := RE_ATC_GENERIC.search(line)):
            return self._generic_atc(int(m.group(2)), log_time(line) or time.time())
        if "<ObjectiveUpserted>" in line:
            m = RE_OBJ_STATE.search(line)
            if m and (c := self.contracts.get(m.group(1))):
                o = self._objective(c, m.group(2))
                state = m.group(3).rsplit("_", 1)[-1].lower()
                if o and state in ("completed", "failed", "withdrawn", "abandoned"):
                    new = {"completed": "done", "abandoned": "withdrawn"}.get(state, state)
                    if o.status != new:
                        self._set_status(c, o, new, log_time(line) or time.time())
                    return True
                # An existing pickup moved to "in progress" (not one being created): you've loaded some of its cargo
                # but the game wants the rest (e.g. 11 of the boxes at the freight elevator, 4 left). Shown as
                # "Partly collected" until the game says it's complete.
                if o and state == "inprogress" and o.kind == "pickup" and o.status == "active" and m.group(4) != "1":
                    o.partial = log_time(line) or time.time()
                    c.updated_at = o.partial
                    return True
            return False
        for rx, mapper in ((RE_MISSION_ENDED, lambda s: s.rsplit("_", 1)[-1].lower()),
                           (RE_END_MISSION, lambda s: s.lower())):
            if (m := rx.search(line)) and (c := self.contracts.get(m.group(1))):
                state = {"completed": "complete", "complete": "complete", "abandon": "abandoned",
                         "abandoned": "abandoned", "failed": "failed", "fail": "failed"}.get(mapper(m.group(2)))
                if state and c.status == "active":
                    self._close(c, state, line)
                    return True
                return False
        if "[QuantumTravel]" in line and "CSCItemNavigation" in line:
            return self._quantum(line)
        if "<ResolveSpawnLocation Location Not Found>" in line:
            self.spawn_unplaced = log_time(line) or time.time()
            return False
        if "<Update Inventory Location>" in line and not self.player_name:
            pm = re.search(r"Player \[([^\]]+)\] is changing location", line)
            if pm:
                self.player_name = pm.group(1)
        if "<Update Inventory Location>" in line and (m := RE_INV_MOVE.search(line)):
            return self._moved(int(m.group(1)), int(m.group(2)), int(m.group(3)), int(m.group(4)),
                               log_time(line) or time.time())
        if "<Vehicle Destroyed>" in line and (m := RE_VEH_DESTROYED.search(line)):
            self.wrecks = [w for w in getattr(self, "wrecks", []) if (log_time(line) or time.time()) - w["at"] < 60][-10:]
            self.wrecks.append({"zone": m.group(1), "cls": m.group(2), "owner": m.group(3), "reason": m.group(4),
                                "level": int(m.group(6)), "killer": m.group(7), "at": log_time(line) or time.time()})
            return False
        if "CActor::Kill:" in line and (m := RE_ACTOR_KILL.search(line)):
            if not self.player_name or m.group(1) == self.player_name:
                self.kill_line = {"killer": m.group(3), "weapon": m.group(5) or m.group(4), "damage": m.group(6),
                                  "at": log_time(line) or time.time()}
            return False
        if "<[ActorState] Dead>" in line and (m := RE_DEATH.search(line)):
            return self._died(m.group(1), m.group(3), log_time(line) or time.time(), m.group(2))
        if m := RE_LOCATION.search(line):
            code = m.group(1)
            sysm = SYSTEM_RE.match(code)
            jp = self.jump_station(code)
            if jp:
                sysm = re.match(r"(\w+)", jp[0])           # RR_JP_PyroStanton: you're in Pyro
            ts = log_time(line) or time.time()
            place = self.place_for_code(code)
            pbody = self.nav.locations[place].body if place else None
            gate = jp or (self.gate_of_name(place) if place else None)
            if gate:
                self.last_gate = {"in": gate[0], "to": self.gate_to(gate[1]), "at": ts}
            self.where = {"code": code, "system": sysm.group(1).capitalize() if sysm else
                          (self.nav.locations[place].system if place else self.where.get("system")),
                          "body": self._body_by_internal(code.split("_")[0]) or pbody, "at": ts}
            cur = self.cur or {}
            if cur.get("landing") and ts - cur.get("at", 0) < 120 and place:
                # this arrival's id is that place: remember it. Outposts often keep the system id as your location and
                # only give the pad its own id; learning the system id as the outpost made every later spawn and
                # flight read as that outpost (Gallete Family Farms on spawn, still shown flying into Teasa).
                key = self._loc_key(cur.get("landing"), cur["id"])
                if key:
                    self.loc_ids[key] = place
                self.cur["place"] = self._resolve_loc(cur.get("landing"), cur["id"])
            if place:
                self._learn_after_jump(place, ts, "named location")
            return True
        return False

    # ------------------------------------------------------------ quantum travel
    def dest_place(self, dest):
        """A jump destination -> known place (learned, or readable from its own name). None if unknown
        or ambiguous (a template shared by several places)."""
        d = self.dest_ids.get(dest)
        if d and self.dest_is_specific(dest):
            return None if d.get("ambiguous") else d["place"]
        if RE_DYNAMIC_DEST.match(dest or ""):
            return None                                  # a marker made on the fly: no place to name
        direct = self.place_for_code(dest)
        if direct:
            return direct
        m = re.search(r"(?i)\bom[-_ ]?(\d)\b", dest)
        body = self._body_by_internal(dest.split("_")[0]) or (self.qt.get("start_body") if self.qt else None)
        if m and body and f"OM-{m.group(1)} ({body})" in self.nav.locations:
            return f"OM-{m.group(1)} ({body})"
        key = _compact(dest)
        for n in self.nav.locations:
            if _compact(n) == key:
                return n
        return None

    @staticmethod
    def dest_is_specific(dest):
        """Only destinations with their own id can be learned. Generic names like
        'ObjectContainer_RestStop' are shared by many places."""
        return bool(re.search(r"\d{5,}|\{[0-9A-Fa-f-]{20,}\}", dest or ""))

    def learn_dest(self, dest, place, how):
        """Remember what a jump destination is. A destination seen at two different places (a shared
        building template) is marked ambiguous and not used."""
        if not dest or place not in self.nav.locations or not self.dest_is_specific(dest):
            return False
        d = self.dest_ids.get(dest)
        if d and d["place"] != place:
            if how == "reading":                 # a /showlocation beats a guess from landing nearby
                d.update(place=place, n=1, ambiguous=False, how=how)
            else:
                d["ambiguous"] = True
        elif d:
            d["n"] = d.get("n", 1) + 1
        else:
            self.dest_ids[dest] = {"place": place, "n": 1, "ambiguous": False, "how": how}
        if self.qt.get("dest") == dest:
            self.qt["place"] = self.dest_place(dest)
        self._save()
        return True

    def _learn_after_jump(self, place, ts, how):
        """Landed/docked (or the game named where you are) within 4 minutes of arriving from a jump:
        that jump's destination was this place."""
        q = self.qt or {}
        if q.get("arrived") and not q.get("learned") and 0 <= ts - q["arrived"] <= 240:
            q["learned"] = True
            self.learn_dest(q["dest"], place, how)

    def _quantum(self, line):
        ts = log_time(line) or time.time()
        ship = RE_QT_SHIP.search(line)
        ship_id = ship.group(2) if ship else None
        if m := RE_QT_SELECT.search(line):
            self.qt = {"dest": m.group(1), "ship": ship_id, "selected": ts, "arrived": None,
                       "start": (self.qt or {}).get("start") if (self.qt or {}).get("dest") == m.group(1) else None,
                       "start_body": None, "place": None, "learned": False}
            self.qt["place"] = self.dest_place(m.group(1))
            # A jump to a planet or moon itself ("pyro5e" is Fuego): no place to name, but the body is known
            self.qt["body"] = self._body_by_internal(m.group(1)) if not self.qt["place"] else None
            self._route_set(self.qt["place"], ts)
            return True
        if m := RE_QT_START.search(line):
            start = m.group(1).strip()
            if self.qt and self.qt.get("dest") == m.group(2):
                self.qt["start"] = start
                b = start if start in self.nav.bodies else (self.nav.locations[start].body if start in self.nav.locations else None)
                self.qt["start_body"] = b
                self.qt["place"] = self.dest_place(m.group(2))
                ssys = self.system_of_start(start, ts)
                self.qt["start_system"] = ssys
                if ssys:
                    self._system_seen(ssys, ts, "QTSTART:" + start)
            return True
        if "has arrived at final destination" in line:
            q = self.qt or {}
            # Arrival lines are logged for other ships nearby too: only count the ship that jumped.
            if q.get("dest") and not q.get("arrived") and (not q.get("ship") or q["ship"] == ship_id) \
                    and ts - (q.get("selected") or 0) < 3600:
                q["arrived"] = ts
                self.cur = {"id": None, "landing": 0, "at": ts, "place": None, "left": None,
                            "near": q.get("place"), "near_body": q.get("body"), "jump": q["dest"]}
                return True
        return False

    def _sale_line(self, line):
        """Note a commodity sold (or bought) at a terminal, or ore sold to a refinery (see RE_SELL_COMMODITY)."""
        ts = log_time(line) or time.time()
        mine = lambda pid: not self.player_geid or pid == str(self.player_geid)
        if m := RE_SELL_COMMODITY.search(line):
            if mine(m.group(2)):
                self.sales = (self.sales + [{"at": ts, "how": m.group(1).lower(), "shop": m.group(3),
                                             "amount": float(m.group(4)), "guid": m.group(5).lower()}])[-80:]
        elif "OnSellToRefineryPressed" in line:
            self._refinery_sell_at = ts
        elif (m := RE_SELL_REFINERY.search(line)) and mine(m.group(1)) and 0 <= ts - self._refinery_sell_at < 15:
            self._refinery_sell_at = 0.0
            self.sales = (self.sales + [{"at": ts, "how": "refinery", "shop": m.group(2), "amount": None, "guid": None}])[-80:]
        elif "RefineryTransactionResponse" in line and "Error" in line and "Selling" in line:
            if self.sales and self.sales[-1]["how"] == "refinery" and 0 <= ts - self.sales[-1]["at"] < 10:
                self.sales.pop()                          # that refinery sale didn't go through

    def _resolve_loc(self, landing, loc):
        """A location id -> place. A city's landing-zone id covers the whole city (spaceport, shops,
        hangars): moving between them isn't logged, so we don't guess which part you're in. Buildings
        with their own inventory (a hospital, say) get their own id."""
        key = self._loc_key(landing, loc)
        return self.loc_ids.get(key) if key else None

    def _loc_key(self, landing, loc):
        """The key a place is learned under: its location id, or its pad id when the location is the system's."""
        if str(loc) in self.space_ids:
            return f"pad:{landing}" if landing else None
        return str(loc)

    def _space_id(self, loc):
        loc = str(loc)
        if loc and loc != "0":
            self.space_ids.add(loc)
            self.loc_ids.pop(loc, None)

    def _moved(self, old_landing, landing, old_loc, loc, ts):
        """The game logs a location change with ids whenever you land, dock, take off, respawn or move
        between areas (a city and its spaceport, say). We learn which place each id is from the named
        location logged right after, and track where you are."""
        prev = self.cur.get("place") if self.cur else None
        # The first location after loading in (or the pad named within a minute of it)
        login = not self.cur or bool(self.cur.get("login") and ts - self.cur.get("at", 0) < 60)
        if landing == 0 and old_landing == 0 and old_loc == 0:
            # Spawned (logging in, or respawning after death): not a take-off. Where comes next.
            if ts - self.spawn_unplaced < 180:
                self._space_id(loc)               # the game put you in "the system", not a named place
            self.cur = {"id": loc, "landing": 0, "at": ts, "place": self._resolve_loc(0, loc),
                        "left": None, "spawned": True, "died_near": (self.cur or {}).get("died_near"),
                        "cause": (self.cur or {}).get("cause"), "login": login}
            self._doubt_login()
            return True
        if landing == 0:
            self._space_id(loc)                   # flying: this id is the system's, never a place
            if old_landing == 0:
                return False                      # already in flight: nothing new
            if self.cur and not self.cur.get("landing") and not self.cur.get("spawned") and self.cur.get("at"):
                # Already flying (took off, or a quantum jump just ended) and the game logs another move with the
                # old pad still in "Landing [x] -> [0]": it keeps the last pad it gave you until you set down again
                # (seen after leaving Stanton Gateway (Pyro) and jumping to Fuego). That's no take-off: before, it
                # wiped the jump's arrival, and the map, status line and location overlay fell back to the gateway
                # station you'd left minutes and a whole jump earlier.
                return False
            self.cur = {"id": loc, "landing": 0, "at": ts, "place": None, "left": prev}
            return True
        place = self._resolve_loc(landing, loc)
        spawned = bool(self.cur and self.cur.get("spawned") and ts - self.cur.get("at", 0) < 60)
        self.cur = {"id": loc, "landing": landing, "at": ts, "place": place, "left": None,
                    "spawned": spawned, "died_near": (self.cur or {}).get("died_near") if spawned else None,
                    "cause": (self.cur or {}).get("cause") if spawned else None, "login": login}
        self._doubt_login()
        place = self.cur["place"]
        if place:
            self._learn_after_jump(place, ts, "landing")
            L = self.nav.locations[place]
            self.where = {"code": "PLACE:" + place, "system": L.system, "body": L.body, "at": ts}
        return True

    def _doubt_login(self):
        """Logging in, a learned id isn't proof you're at an outpost: the id can cover a wider area, and it put a player
        several km away at microTech Logistics Depot S4LD13. The place is kept as "maybe" until the log names it or a
        /showlocation is close to it (api_map._log_spot_any). Cities, stations and Levski have ids of their own."""
        cur = self.cur
        L = self.nav.locations.get(cur.get("place") or "") if cur.get("login") else None
        if L is not None and L.kind == "surface" and L.category not in ("city", "station"):
            cur["maybe"], cur["place"] = cur["place"], None

    def death_cause(self, actor, from_zone, ts):
        """What killed you, as far as the log says: {"by": name or None, "how", "ship", "reason", "weapon", "damage"}.
        A ship you were thrown out of was destroyed just before (its Vehicle Destroyed line names who the game credits);
        older game versions also logged who killed you on foot. None when the log has neither."""
        nobody = ("", "none", "null", "unknown", "nobody")     # the log writes 'None' when no one is credited
        k = getattr(self, "kill_line", None)
        if k and abs(ts - k["at"]) < 30:
            by = k["killer"] if k["killer"] and k["killer"] != actor and k["killer"].strip().lower() not in nobody else None
            return {"by": by, "how": "killed" if by else "died", "weapon": k.get("weapon"), "damage": k.get("damage"),
                    "ship": None, "reason": None}
        w = next((w for w in reversed(getattr(self, "wrecks", [])) if w["zone"] == from_zone and abs(ts - w["at"]) < 30), None)
        if w:
            by = w["killer"] if w["killer"] and w["killer"] != actor and w["killer"].strip().lower() not in nobody else None
            return {"by": by, "how": "ship destroyed", "ship": re.sub(r"(\d)([A-Z])", r"\1 \2", vehicle_name(w["cls"])), "reason": w["reason"],
                    "reason_text": WRECK_REASONS.get(w["reason"], w["reason"]), "weapon": None, "damage": None}
        return None

    def _died(self, actor, zone, ts, from_zone=""):
        """You died; the zone you were thrown into names the planet/moon you were near."""
        if self.player_name and actor != self.player_name:
            return False
        m = RE_OOC.search(zone)
        near = None
        if m:
            name = {"ariel": "Arial"}.get(m.group(2).lower(), m.group(2))
            near = next((b for b in self.nav.bodies if b.lower() == name.lower()), name)
        else:                                       # thrown into the planet's own zone ('pyro4'): its game code
            near = self._body_by_internal(zone)
        threats = [{k: c[k] for k in ("name", "threat", "age")} for c in self.contacts_view(ts)]     # what turned up just before
        self.cur = {"id": None, "landing": 0, "at": ts, "place": None, "left": None, "dead": True, "died_near": near,
                    "threats": threats, "cause": self.death_cause(actor, from_zone, ts)}
        return True

    def _contact(self, code, eid, ts):
        """A ship streamed in near you (see RE_SHIP_ATC). Kept for 15 minutes. "safe" when it came while you
        were inside an armistice zone or landed: those are parked ships, not ones coming for you."""
        cur = self.cur or {}
        safe = bool(self.armistice and self.armistice[0]) or bool(cur.get("landing")) or not self.in_pu
        old = next((c for c in self.contacts if c["id"] == eid), None)
        if old:
            old.update(at=ts, safe=safe)
        else:
            self.contacts.append({"id": eid, "code": code, "name": vehicle_name(code), "threat": ship_threat(code),
                                  "at": ts, "safe": safe})
        self.contacts = [c for c in self.contacts if ts - c["at"] < 900][-40:]
        return not safe

    def contacts_view(self, now=None):
        """Ships that streamed in near you out in the open in the last 10 minutes, newest first, with a level:
        "high" (a fighter or interdictor turned up in the last 3 minutes), "watch" (any ship in the last 3
        minutes) or "seen". Empty while you're safe in an armistice zone or landed."""
        now = now or time.time()
        cur = self.cur or {}
        if (self.armistice and self.armistice[0]) or cur.get("landing") or cur.get("dead"):
            return []
        out = []
        for c in sorted(self.contacts, key=lambda c: -c["at"]):
            age = now - c["at"]
            if c["safe"] or age > 600 or age < -60:
                continue
            fresh = age < 180
            out.append({**c, "age": max(0, round(age)),
                        "level": "high" if fresh and c["threat"] != "ship" else "watch" if fresh else "seen"})
        return out[:8]

    def _close(self, c, state, line):
        ts = log_time(line) or time.time()
        c.status, c.updated_at, c.closed_at = state, ts, ts
        for o in c.objectives:
            if o.status == "active":
                self._set_status(c, o, "done" if state == "complete" else "withdrawn", ts)

    def _activity(self, text, line, place=None):
        ts = log_time(line) or time.time()
        self.activity = {"text": text, "at": ts}
        # A shop or landing area you used names the place you're at, so it says which system you're in.
        # This is often the only sign of a wormhole jump in the log (nothing is written for the jump),
        # e.g. "SCShop_AdminOffice_NyxSocialStation" right after arriving in Nyx.
        sysname = self.system_of_name(place) if place else None
        if sysname:
            self._system_seen(sysname, ts, f"ACTIVITY:{place}")
        return True

    def _physics_stats(self, line):
        """Collect the planets of one physics stats dump; at its end, a system that's newly loaded (or
        the only one left) is the one you're in."""
        if "STATS BEGIN" in line:
            self._phys = set()
            return False
        if "STATS END" in line:
            now, self._phys = self._phys or set(), None
            prev, self.phys_systems = set(self.phys_systems), sorted(now)
            new = now - prev
            if len(now) == 1:
                sysname = next(iter(now))
            elif prev and len(new) == 1:
                sysname = next(iter(new))
            else:
                return False                  # first dump of the session, or nothing changed
            return self._system_seen(sysname, log_time(line) or time.time(), "PHYSICS:" + sysname)
        if self._phys is not None and (m := RE_PHYS_PLANET.search(line)) and (n := RE_PLANET_SYS.match(m.group(1))):
            self._phys.add(n.group(1).capitalize())
        return False

    def _system_seen(self, sysname, ts, code):
        """The log shows you're in this system (a hangar or shop that only exists there). Updates the
        system only: which place you're at still comes from the location lines."""
        if sysname == self.where.get("system") or ts < (self.where.get("at") or 0) - 5:
            return False
        self.where = {**self.where, "system": sysname, "at": ts, "code": code, "body": None}
        return True

    def system_of_name(self, name):
        """System of a place named in the log ("Nyx Social Station", "Levski"), or None if unsure.
        Gateways are named after the system they lead to, so the name alone isn't trusted for them."""
        if not name:
            return None
        key = re.sub(r"[^a-z0-9]", "", name.lower())
        if "gateway" in key:
            return None                                   # every system has gateways named after others
        hits = {L.system for n, L in self.nav.locations.items()
                if L.system and re.sub(r"[^a-z0-9]", "", re.sub(r"\s*\([^)]*\)$", "", n).lower()) == key}
        if len(hits) == 1:
            return hits.pop()
        if hits:
            return None                                   # same name in two systems
        m = re.search(r"\b(Stanton|Pyro|Nyx)\b", name, re.I)
        return m.group(1).capitalize() if m else None

    def _medical_note(self, text, ts):
        """A hospital / clinic notification, filed under where the log has you now (the city, station…)."""
        room = RE_MED_ROOM.search(text)
        last = self.medical[-1] if self.medical else None
        if last and last["text"] == text and abs(ts - last["at"]) < 5:
            return                                          # the same line logged twice
        self.medical = (self.medical + [{"text": text, "at": ts, "place": self.cur.get("place") or None,
                                         "room": f"{room.group(1).title()} {room.group(2)}" if room else None}])[-40:]
        self.version += 1

    def medical_at(self, places):
        """Hospital / clinic notifications logged at any of these places, newest first."""
        with self.lock:
            return [dict(m) for m in reversed(self.medical) if m.get("place") in places]

    def _notification(self, full: str) -> bool:
        ts0 = log_time(full) or time.time()
        if "channel '" in full and (c := RE_CHANNEL.search(full)):
            if not self.player_name or c.group(3).strip() == self.player_name:
                self.vehicle = {"name": c.group(2).strip(), "aboard": c.group(1) == "joined", "at": ts0}
                return True
            return False
        if "Hangar Request Completed" in full:
            self.hangar_at = ts0
            return False
        if "Armistice Zone" in full:
            self.armistice = ("Entering" in full, ts0)
            return True
        m = RE_NOTE.search(full)
        if not m:
            return False
        text, mid, oid = m.group(1), m.group(2) or "", m.group(3) or ""
        text = " ".join(text.split()).rstrip(": ").strip()
        ts = log_time(full) or time.time()
        if not (mid and mid != ZERO_ID) and not re.match(r"(?i)(contract|objective|new objective)\b", text) \
                and RE_MEDICAL.search(text):
            self._medical_note(text, ts)
            return True
        if j := RE_JURISDICTION.match(text):
            if j.group(1) in self.nav.bodies:
                self.where = {**self.where, "body": j.group(1), "system": self.nav.bodies[j.group(1)].system}
            return False
        kind, _, rest = text.partition(":")
        rest = rest.strip()
        has_id = mid and mid != ZERO_ID
        latest = next((c for c in sorted(self.contracts.values(), key=lambda c: -c.accepted_at)
                       if c.status == "active"), None)
        c = self.contracts.get(mid) if has_id else latest

        if kind == "Contract Accepted":
            cid = mid if has_id else f"noid-{int(ts * 1000)}"
            c = self._contract(cid, ts, rest)
            c.name, c.status = rest, "active"
            sysm = re.search(r"\b(Stanton|Pyro|Nyx)\b", rest, re.I)
            c.system = c.system or (sysm.group(1).capitalize() if sysm else self.where.get("system"))
            c.coords = text_coords(full) or c.coords
            for o in c.objectives:
                self._place_from_coords(c, o)
            return True
        if kind == "New Objective":
            if c is None:
                c = self._contract(mid if has_id else f"noid-{int(ts * 1000)}", ts, "Contract")
            o = self._objective(c, oid, rest)
            if o:
                o.text = rest
            else:
                o = Objective(oid or f"t{len(c.objectives)}", rest, "active", objective_kind(rest, oid))
                c.objectives.append(o)
            if not self._place_from_coords(c, o, text_coords(full)) and not o.location and not need_item(rest):
                o.location = self._match_location(o)       # item names aren't places ("Ermer Family Farms")
                o.found = "text" if o.location else o.found
            self._share_pickup_spots(c)
            c.updated_at = ts
            return True
        if kind in ("Objective Complete", "Objective Withdrawn", "Objective Failed"):
            status = {"Objective Complete": "done", "Objective Withdrawn": "withdrawn",
                      "Objective Failed": "failed"}[kind]
            if has_id and c:
                o = self._objective(c, oid, rest)
                if o and o.status == "active":
                    self._set_status(c, o, status, ts)
                    return True
                return False
            # No MissionId on the notification: find the objective by its text. Two contracts can have the
            # same one ("Collect Constellation MK V Cntr. Gold Box from RSI Event Platform") at platforms
            # far apart, so with more than one open, only the one where you are counts. If that can't be
            # told, none is marked here: the game's <ObjectiveUpserted> line names the contract's id and
            # marks the right one.
            cands = [(x, o) for x in ([c] if c else []) + [x for x in self.contracts.values() if x is not c]
                     if x and (o := self._objective(x, oid, rest)) and o.status == "active"]
            if len(cands) > 1:
                cands = self._where_you_are(cands)
            if len(cands) == 1:
                self._set_status(cands[0][0], cands[0][1], status, ts)
                return True
            return False
        if kind in ("Contract Complete", "Contract Failed", "Contract Abandoned"):
            if not has_id:  # old logs: match by name
                c = next((x for x in sorted(self.contracts.values(), key=lambda x: -x.accepted_at)
                          if x.status == "active" and x.name == rest), None)
            if c and c.status == "active":
                self._close(c, {"Contract Complete": "complete", "Contract Failed": "failed",
                                "Contract Abandoned": "abandoned"}[kind], full)
                return True
        return False

    def _navpoint(self, line):
        """A marker paired with a long-range quantum beacon: its open-space spot can't be worked out from where you
        were (the log gives it only relative to the mission area's own zone, whose position isn't logged), so the
        guess near you is dropped and the objective says to jump to its beacon instead."""
        m = RE_NAVPOINT.search(line)
        if not m or "LongRange" not in m.group(2):
            return False
        ids = self._marker_ents.get(m.group(1))
        c = self.contracts.get(ids[0]) if ids else None
        o = self._objective(c, ids[1]) if c else None
        if not o or not o.space or o.found == "manual":
            return False
        o.space["beacon"] = m.group(2)
        if o.marker and o.marker.get("approx"):
            o.marker = None
        if o.found == "space":
            o.location, o.found = None, "beacon"
        return True

    # ------------------------------------------------------------ markers in the star system's own frame
    # A contract's first objective often comes with its zone being the star system itself (zoneHostId the
    # system's root, e.g. 972325022941 in Nyx): its position is then already system coordinates, billions of
    # metres out ("Talk To Battaglia In Levski": -9.64e9, -11.49e9, Levski on Delamar). That's placed as it is,
    # and it says which system the contract is in: the system Quantum thought you were in when you took it can
    # be wrong (a Nyx contract shown as Stanton, whose wrong system then kept its next, open-space objective
    # off the map). Before, these were taken as an offset from the nearest station and landed 2x as far out.
    SYSTEM_FRAME_M = 1.0e9

    def _system_at(self, pos):
        """The one system with a planet, moon or asteroid right at pos (on it or in low orbit), else None. Every
        system uses the same coordinates, so only a point that close is taken as proof."""
        hits = {b.system for b in self.nav.bodies.values()
                if b.kind != "star" and b.radius_m > 0
                and math.dist(pos, b.center) <= max(1.5 * b.radius_m, b.radius_m + 50_000)}
        return next(iter(hits)) if len(hits) == 1 else None

    def _system_frame_marker(self, c, o, pos, ts):
        """A marker in system coordinates: (body, local pos) to place it on a body, "space" if it was placed in
        open space, None if it isn't one (or the system can't be told)."""
        if math.sqrt(sum(v * v for v in pos)) < self.SYSTEM_FRAME_M:
            return None
        ssys = self._system_at(pos)
        if not ssys:
            return None
        c.system = ssys
        o.space = None
        b = self.nav.body_near(tuple(pos), ssys)
        if b is not None:
            return b.name, list(b.to_local(tuple(pos), ts))
        o.marker = {"body": None, "system": ssys, "pos": list(pos)}
        if o.found != "manual" and not o.location:
            o.location = self._match_location(o)
            o.found = "marker" if o.location else o.found
        self._share_pickup_spots(c)
        return "space"

    def _marker(self, line: str) -> bool:
        m = RE_MARKER.search(line)
        if not m:
            return False
        mid, code, oid, zone = m.group(1), m.group(2), m.group(3), m.group(4)
        pos = [float(m.group(5)), float(m.group(6)), float(m.group(7))]
        ts = log_time(line) or time.time()
        c = self._contract(mid, ts)
        c.code = c.code or code
        if (me := RE_MARKER_ENT.search(line)):
            self._marker_ents[me.group(1)] = (mid, oid)
        sysm = re.search(r"_(Stanton|Pyro|Nyx)_", code, re.I)
        if sysm:
            c.system = sysm.group(1).capitalize()
        o = self._objective(c, oid)
        if o is None:
            o = Objective(oid, "Objective", "active", objective_kind("", oid))
            c.objectives.append(o)
        if o.found == "sibling":            # it has a marker of its own after all
            o.marker = o.zone = o.location = None
            o.found = ""
        frame = self._system_frame_marker(c, o, pos, ts)
        if frame == "space":
            return True
        if frame:
            body, pos = frame
        else:
            # Which system to look in. The contract's own system is where you took it; an interstellar
            # contract's drop-off is in another one, so every system is searched for those. And if nothing
            # in the contract's system has a known place under the marker but another system does, that's
            # where it is (a cross-system contract the code doesn't call interstellar).
            msys = c.system
            far = math.sqrt(sum(v * v for v in pos)) >= 20_000
            if is_interstellar(c.code or code, c.name):
                msys = None
            elif far and msys and not self._any_body_has_place(pos, msys) and self._any_body_has_place(pos, None):
                msys = None
            known = self.zone_bodies.get(zone, "")
            if known.startswith("@") or (not known and far and not self._any_body_has_place(pos, msys)):
                sp = self._space_marker(zone, pos, msys)
                if sp:
                    o.marker = sp[0]
                    if o.found != "manual":
                        o.location, o.found = sp[1], "marker"
                    return True
            body = self._resolve_body(zone, pos, o.text + " " + c.name, msys, c.code or code)
            if body is not None and body.startswith("@"):
                return False
            if body is None and math.sqrt(sum(v * v for v in pos)) >= 20_000:
                # Too far out for a building, not on any planet or at a Lagrange point: open space.
                self._free_marker(o, zone, pos, c.system or self.where.get("system"), ts)
                return True
            if body is None:
                # Marker inside a building or station: the log gives no planet position, only the zone.
                o.zone = zone
                if not o.location:
                    place, how = self._zone_place(zone)
                    if place:
                        o.location, o.found = place, how
                self._share_pickup_spots(c)
                return True
        o.marker = {"body": body, "system": self.nav.bodies[body].system, "pos": pos}
        if o.found != "manual":
            o.location = self._match_location(o)
            o.found = "marker" if o.location else ""
        if not o.location:
            # Not on a known place: name the nearest one so the stop reads "near Canard View" rather
            # than as bare coordinates. The stop itself stays at the exact marker.
            near, d = self._nearest_place(body, pos)
            if near and d <= 60_000:
                o.marker["near_place"], o.marker["near_km"] = near, round(d / 1000, 1)
        self._share_pickup_spots(c)
        if o.zone and o.location:           # this interior belongs to that place: remember it
            self.zone_places[o.zone] = o.location
            self._propagate_zones()
        return True

    # ------------------------------------------------------------- tailing
    @staticmethod
    def _signature(path):
        with open(path, "rb") as f:
            return hashlib.sha1(f.readline()[:512]).hexdigest()

    def _locate_log(self, force=False):
        """Find Game.log. A running Star Citizen wins: its own folder's Game.log is the one being written,
        even if Quantum was pointed somewhere else before (another drive, LIVE vs PTU). Otherwise keep the
        current file if it exists, else the first standard install location that has one."""
        now = time.time()
        if not force and now - getattr(self, "_last_locate", 0) < 2:
            return
        self._last_locate = now
        logs = running_game_logs()
        if logs:
            self._run_seen, self._misses = now, 0
        else:
            self._misses = getattr(self, "_misses", 0) + 1
        # One missed process check (a busy PC, a handle the check couldn't open) isn't the game closing: Quantum
        # forgets your position when the game closes, which made the route line vanish until the next
        # /showlocation. But waiting a whole minute left the app showing you in game long after you'd quit.
        # Closed = three checks in a row without it, at least 6 s apart (or the log says the game shut down).
        quit_logged = getattr(self, "quit_at", 0) > getattr(self, "_run_seen", 0) - 2
        gone = self._misses >= 3 and now - getattr(self, "_run_seen", 0) >= 6
        self.game_running = bool(logs) or (self.proc_seen and not gone and not (quit_logged and self._misses >= 1))
        self.proc_seen = self.proc_seen or self.game_running   # the process check works on this PC
        # Only a Game.log the running game is actually writing. Patching the PTU, the launcher can start the PTU's
        # StarCitizen.exe (fetching its shader cache) without playing: its folder still holds the log of your last
        # PTU session, and reading that put you back where you'd left off there (in Nyx, with its gateway added to
        # your route). A channel's log counts once it's been written since Quantum first saw that game running.
        first = getattr(self, "_proc_first", None)
        if first is None:
            first = self._proc_first = {}
        live = {os.path.normcase(p) for p in logs}
        for k in [k for k in first if k not in live]:
            del first[k]
        for p in logs:
            first.setdefault(os.path.normcase(p), now)

        def fresh(p):
            try:
                return os.path.getmtime(p) >= first.get(os.path.normcase(p), now) - 10
            except OSError:
                return False
        running = [p for p in logs if os.path.isfile(p) and (fresh(p) or (self.log_path and os.path.normcase(p) == os.path.normcase(self.log_path)))]
        if running and (not self.log_path or os.path.normcase(self.log_path) not in map(os.path.normcase, running)):
            self.log_path, self.log_note = running[0], "Found Game.log next to the running Star Citizen"
            return
        if self.log_path and os.path.isfile(self.log_path):
            return
        found = next((p for p in default_log_paths() if os.path.isfile(p)), None)
        if found:
            self.log_path, self.log_note = found, "Found Game.log in the standard install folder"

    def run(self):
        """Tail Game.log. The file is opened, read and closed on every pass rather than held open, so the
        game can move it into logbackups and start a fresh one when it launches; a new file (different
        first line) or a shorter one means a new session, read from the start."""
        while not self._stop.is_set():
            try:
                self._locate_log(force=self.status in ("idle", "not_found"))
                path = self.log_path
                if not path or not os.path.isfile(path):
                    self.status = "not_found"
                    self._stop.wait(2)
                    continue
                sig = self._signature(path)
                size = os.path.getsize(path)
                with self.lock:
                    if self._reopen or sig != self.log_sig or size < self.offset:
                        if sig != self.log_sig or size < self.offset:     # new game session
                            self.log_sig, self.offset, self.zone_bodies = sig, 0, {}
                            self.in_pu, self.pu_at = False, 0.0           # the game was started again: at the menu
                            self.loading = False
                            self._build_read, self.branch = False, ""      # the game may have been updated
                            self.zone_places, self.atc = {}, {}
                            self.phys_systems, self._phys = [], None
                        self._reopen = False
                if self._seen and self._seen[0] == sig and size > self._seen[1]:
                    self.last_growth = time.time()        # written since the last pass: the game is live
                self._seen = (sig, size)
                changed = False
                if size > self.offset:
                    with open(path, "r", encoding="utf-8", errors="replace", newline="") as fh:
                        fh.seek(self.offset)
                        with self.lock:
                            while True:
                                pos = fh.tell()
                                line = fh.readline()
                                if not line or not line.endswith("\n"):
                                    fh.seek(pos)
                                    break
                                changed |= self.feed(line)
                            self.offset = fh.tell()
                with self.lock:
                    self.status = "watching"
                    if changed:
                        self._changed()
            except (OSError, ValueError):
                self.status = "error"
            self._stop.wait(self.interval)
