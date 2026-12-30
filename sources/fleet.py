"""Star Citizen Wiki data for the UEX tabs and My Fleet (api.star-citizen.wiki and starcitizen.tools,
community-maintained; please credit them).

- pictures(): each page's main image, many at once (one request per 50 titles), cached on disk.
- loadout(): a ship's swappable slots (power plants, coolers, shields, quantum drive, radar, guns,
  missiles, mining lasers) with the stock component in each, plus its headline stats. From the wiki's
  vehicle API, cached for a week (it only changes with patches).
"""
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

from sources import netcache
from game import gamefiles

UA = {"User-Agent": "Quantum (Star Citizen route planner; github.com/Sammmy1036/Quantum)"}
PAGES_API = "https://starcitizen.tools/api.php"
VEHICLE_API = "https://api.star-citizen.wiki/api/v3/vehicles/"

# Slot types a player can swap, how they're labelled, and the UEX item category that fills them.
SLOT_TYPES = {
    "PowerPlant": ("Power plant", ("power plant",)),
    "Cooler": ("Cooler", ("cooler",)),
    "Shield": ("Shield", ("shield generator", "shield")),
    "QuantumDrive": ("Quantum drive", ("quantum drive",)),
    "JumpDrive": ("Jump module", ("jump module", "jump drive")),
    "Radar": ("Radar", ("radar",)),
    "WeaponGun": ("Gun", ("gun", "weapon")),
    # The rack on a missile hardpoint: it decides how many missiles go there and how big (each one is its own slot)
    "MissileLauncher": ("Missile rack", ("missile rack", "missile launcher")),
    "Missile": ("Missile", ("missile",)),
    "WeaponMining": ("Mining laser", ("mining laser",)),
    "MiningModifier": ("Mining module", ("mining module",)),
    # Ore pods are cargo containers in the game files (Ship.Container.Cargo, Cargo_ShipMining_Pod_...): only the
    # mining ones count as a slot (see ORE_POD), never a ship's ordinary cargo grids
    "Container": ("Ore pod", ("ore pod",)),
    "SalvageHead": ("Salvage head", ("salvage head", "salvage beam")),
    # The scraper modules a salvage head takes (Abrade, Cinch, Trawler…): speed, radius and efficiency
    "SalvageModifier": ("Scraper module", ("scraper module", "salvage modifier")),
}
# Swapped in game even where the wiki doesn't mark the port editable (turret-mounted lasers, salvage arms)
ALWAYS_SLOTS = ("Missile", "WeaponGun", "JumpDrive", "WeaponMining", "MiningModifier", "SalvageHead", "SalvageModifier", "Container")
ORE_POD = re.compile(r"(?i)Mining_Pod|ore_?pod|mining_?pod")
# The Prospector carries four spare pods stowed folded (hardpoint_stored_pod_1..4, Cargo_ShipMining_Pod_Prospector_
# Collapsed) beside the four in use (hardpoint_mining_pod_1..4): the spares aren't slots, and don't add capacity
STORED_POD = re.compile(r"(?i)stored_?pod|_collapsed\b|collapsed")
WORK_TYPES = ("WeaponMining", "SalvageHead", "MiningModifier", "SalvageModifier", "Container")
ORDER = list(SLOT_TYPES)
# Parts that aren't swapped but use power: Erkul's "thrusters" bar is the flight controller.
FIXED_TYPES = {"FlightController": "Flight controller", "LifeSupportGenerator": "Life support"}
# Jump modules (Ship.JumpDrive), from the Star Citizen Wiki (4.9-4.10): the game-file stats don't have
# them yet. A ship's jump module is the size of its quantum drive (S1 Avenger, S2 Cutlass, S3 Carrack,
# S4 Idris); the wiki's "Used by" lists bear that out. jump_align / jump_tune: alignment and tuning
# rates (higher is quicker), jump_fuel: fuel use multiplier (lower is better).
JUMP_MODULES = {
    "c8797bce-6220-4d1e-bc6d-23da4a366a6d": {"name": "Explorer", "type": "JumpDrive", "size": 1, "grade": "A", "class": "Civilian",
                                             "maker": "Tarsus", "stats": {"jump_align": 0.33, "jump_tune": 0.2, "jump_fuel": 1, "health": 130}},
    "14cbe476-4050-4af5-8635-178519722f4b": {"name": "Excelsior", "type": "JumpDrive", "size": 2, "grade": "C", "class": "Civilian",
                                             "maker": "Tarsus", "stats": {"jump_align": 0.2, "jump_tune": 0.22, "jump_fuel": 1.5, "health": 350}},
    "59346c37-671d-4aae-9eff-d38e13caa9c0": {"name": "Exodus", "type": "JumpDrive", "size": 3, "grade": "C", "class": "Civilian",
                                             "maker": "Tarsus", "stats": {"jump_align": 0.2, "jump_tune": 0.24, "jump_fuel": 4.5, "health": 960}},
    "af671ad3-d55d-44b3-8617-473bd3dc0da6": {"name": "Exfiltrate", "type": "JumpDrive", "size": 4, "grade": None, "class": "Bespoke",
                                             "maker": "Wei-Tek", "stats": {"jump_align": 0.2, "jump_tune": 0.26, "jump_fuel": 8, "health": 41000}},
}


def stock_jump_module(size):
    """The jump module a ship comes with for a quantum drive of this size, as a slot's stock item."""
    uid, it = next(((u, m) for u, m in JUMP_MODULES.items() if m["size"] == size), (None, None))
    return None if not it else {"name": it["name"], "grade": it["grade"], "class": it["class"], "size": it["size"],
                                "maker": it["maker"], "uuid": uid, "stats": dict(it["stats"])}


# The number that ranks components of each kind ("best" first)
KEY_STAT = {"WeaponGun": "dps", "Missile": "missile", "Shield": "shield_hp", "QuantumDrive": "qt_speed",
            "Cooler": "cooling", "PowerPlant": "power"}


def _flight_ready(d):
    """True when a wiki vehicle record says the ship is flight ready (in the game). The wiki gives the status
    as a string or as translations ({"en_EN": "Flight Ready"}), under one of two names."""
    st = d.get("production_status") or d.get("status") or ""
    if isinstance(st, dict):
        st = st.get("en_EN") or next((x for x in st.values() if isinstance(x, str)), "")
    return bool(re.search(r"flight[\s_-]*ready", str(st), re.I))


# What a missile rack holds. Marsden racks say it in their number, MSD-<rack size><how many><missile size>: "MSD-543" is
# a size 5 rack with four S3 (Castillo's CST-313 goes the same way; other makers' numbers don't mean this). Else its
# class name does ("MRCK_S05_BEHR_Quad_S03"), else its missile ports are counted.
RACK_NO = re.compile(r"\b(?:MSD|CST)-(\d)(\d)(\d)\b", re.I)
RACK_CLASS = re.compile(r"_(Single|Dual|Triple|Quad|Quint|Hex|Hept|Oct|Octo|Dec|\d+x)_S(\d+)(?![0-9])", re.I)
RACK_WORDS = {"single": 1, "dual": 2, "triple": 3, "quad": 4, "quint": 5, "hex": 6, "hept": 7, "oct": 8, "octo": 8, "dec": 10}


def rack_spec(name, class_name=None, ports=None):
    """{"missiles": how many, "missile_size": their size} of a missile rack; {} when nothing says."""
    m = RACK_NO.search(str(name or ""))
    if m and int(m.group(2)) and int(m.group(3)):
        return {"missiles": int(m.group(2)), "missile_size": int(m.group(3))}
    m = RACK_CLASS.search(str(class_name or ""))
    if m:
        w = m.group(1).lower()
        n = RACK_WORDS.get(w) or int(w.rstrip("x"))
        if n and int(m.group(2)):
            return {"missiles": n, "missile_size": int(m.group(2))}
    sizes = []
    for p in ports if isinstance(ports, list) else []:
        if not isinstance(p, dict) or "missile" not in f"{p.get('name') or ''} {p.get('type') or ''} {p.get('compatible_types') or ''}".lower():
            continue
        z = p.get("sizes") if isinstance(p.get("sizes"), dict) else {}
        z = z.get("max") or p.get("size_max") or p.get("max_size") or p.get("size")
        try:
            sizes.append(int(z))
        except (TypeError, ValueError):
            sizes.append(0)
    if not sizes:
        return {}
    return {"missiles": len(sizes), **({"missile_size": max(sizes)} if max(sizes) else {})}


def _get(url, timeout=20):
    with netcache.fetch(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def title_of(ref):
    """A wiki URL or a plain name -> page title."""
    return urllib.parse.unquote(str(ref or "").rstrip("/").rsplit("/", 1)[-1]).replace("_", " ").strip()


# The Vanduul clans' logo, the one the Star Citizen Wiki has no file for. Built in, so no other site is asked for it.
VANDUUL_LOGO = ("data:image/png;base64,"
                "iVBORw0KGgoAAAANSUhEUgAAAKAAAABQCAQAAAA0VLa/AAASc0lEQVR42u2caYAV1ZmG33PqNjQgiBAW9w1FETWCDipijAtuqBijQWOIa9w1Iy"
                "qj40SDJkaNuITROBFHY6IOxOhoNLjhQkBlEXcWNxYBBWVvmr63qp78qNPVd+u+dW/fhvyw+EN3161b5z3f8n7v+c6RhMHiYfTtJUnCSAzlad7g"
                "BYZHP5e43f3PfgtehAL9+Yromk/3liFMGeikvVSjheaLb+Fz12D1VCCU0lI1lEK8P1OpYz1f8OOS5rpJLGDzBhSsxIWEBMDz7FLahScCEAIL6L"
                "25HXlzhxEMHoZLAFjINqXfKKXtFQoZSZ3VQ19uXvhMyOE6Qp/rMVOHMWzi7/dMoEBib0nSJLMUzwSlAAxkFcrICIWbNfdZE3Cx7lCtpAO4WGHl"
                "EGJkJWHKGpEJqFV79dMJkqR3MCr9/UwDAkLgG/bafE6EkbiYAGggZCW7Vv4u5TMLR+V+xit8xCoX0s5J8vnUvwp5MCEXaZykUJ6M3tOKRPNfzO"
                "5kAlIaou6aZpYm/Kg1AaP1m8YHSZK8ZF/6L2CBWIl/ox4IgJA0J5X/Jk33syv/z0bgE45P8hw8iZ35hpAMASEhAD+K/lLKAsue5za6BqhWyCqU"
                "9JVmx3ZQjg330j6y2kaj1VdSoF31n7xiNrQcS7EmYBeNVzeFziNDoa81I8k7pPSxDlSozV/ItRdCRqFSmqol5SQQl4AO0X3qK6OUpEBWUqAt1E"
                "kbSmVeDtPD2kGhrEukKKVJ+hybIAlxGOscbdxMLuwC+CNAgA9MrySBcDhLXfkVEACQBmaxRUtUGE+iD8uADNnXVLZLWFZQw6vu45sNQIlaZuHT"
                "ADzHVskrIle3tGc0dYBPiI9PgE8IrOW8lkaEkdiWV9z4M4Ss4Ddcy7l0TfwOWJ4h3LwAsh0nswqAj+mTJHTn0hVucJaXez3OwJITtwvvAb4jLn"
                "BVIRUqEQNNyOLNFwHxFOomjVQPBfqT5ukJ8wm2FPuPiS9sq5T20OUKJVkho1c1Xe3ka5p5MkotzVMXBTpOeyujGoWymq979CBeVFKUQeHZg09g"
                "01sghpTED9zc/7Wcmcfi4XETC/mc9VmxbxX9cyNcCfJ0CjgHXkCfSm1AHEsGWEW/TQdgBBT7ssTxrvMlapLCJ0nsQp2DLgSXCOfQDQ8Pm2QcGD"
                "rwazYAazhRIlWRCoQnMYaQgOHJ408VEkd7rmARELKOq8t7eTozgD8T4rsiIIJxNseVL8kxlN8xtLTpYLCYIndhMHg8Cdxd9IY2iHxYOjMBAJ80"
                "p5ZFedpzM7NY55w2IMDHZx0/ZcvK6+bksBe5EytxKfDwpnDhyMa5B8jgA+OkZBIqlpR708LrgdJRrwUqZBNMXTuu4y9FV0liAN+gHaZt1WCsRC"
                "1X4zuuto4ByezeAf89FhGQBpYzlReYxGSmcz89sJWGn9IjxpP4maPngwveF4NhPAC3tK2sj5U4nDddzAqAmXRJZiUSPbmbtU78WMcQOtCeGmrp"
                "3MolhBIWiMVgmEbIBuAmiVR+QO/A20DIWvZpOzfGShzImlh18Qk5NUn4liSG8X4W8I/nm0BLP7eSbhmJy8kQEhDyLr3yzAwjcburRY9vKwDx8O"
                "jCNFelhqSB35dyXwyexJE8TtoVayGwgr1dVjTNgVUKQoyE5XTu5A4Oa+5+l7bGxSJXCDxH95xvdZaxgRC4ui0AjGCQGBNbXwA8SseWbcXBdykb"
                "42ItJE3IbDrnD9ktCFnndLWJ/OEsl4LeoLY4hNRInBFrpo1vcUUOShiJ3VkGwMukqh0HnQt25FzqHekNgfHNvXQeYb6UwJX6Tdet+XErD8w/MI"
                "OeLcU2x0SnAfUEjMUWhc9K9GaG04lwxCvk7gIzoyNTgIA6hlSXTmMw1DKKGTHh9UlzSSk3w0h0Y6yDHAf8AiZwZb7lYiQ6Moon+KEkMYrlnNjS"
                "OLASB1BPACwtLqBhJfryXvz9jQDC2Lz7sRJnu6rwD9V1YqzEWGf8IQEZ4PZS3A+LZUdej+21US08o9DiMBi68zQAX7CDs9tFnN78FOFJ/BxoAF"
                "4qRt/wJGpjsY+YuDfgc1c+gAbDFswEQhbRo3pOjCdxAml8/FhyeogOpeCTJB6NXz50n5xFj8KalZSTtNL4LKGvJHERsJ4DmjMGPInrXUK7vtBW"
                "8SS25JFY7ApyrPAXhS7suUzsA8OqVdK5ifkgTgCwjIsSOW8tF1DnCrUIvLe5nG2KpQ5JYgo+DfisYoBEO8bjE3BhiwBe5yZoRD6AWIlBTHfv3a"
                "g0fsFbvMF0/sROBSPAwzDKzcj51YqCeBJXOef1gafZsxRLw0rsyKSYNET8/7/pWiRZRJbak3tJuzuXs5/ECPfTRS0C+F9OSs4D0LGS5bHGDfAU"
                "I9mZznRuhrbjSRzABgLgZbq03omx1GDYg68JXfwaT4fSKh0Wj2fcy8NCxnEZQyNXzYPPk+jKDcwDYDXzeZ7vSRh2YwLzeLV5gQ5P4iRnXTkAYi"
                "S68HZW5p/HiPyYW9xtevC5c+K7kylqCVSOW+Lw/yCpJCKnxJlOYfFZFEW0Yk6PlejHZJcZv2B/tqIm6+/foUOJ4GK5DwoBpB3jgQwZYAM3RDkB"
                "L5u4F9AeRxo+cjO/ju+2JhdjJQ7iWu5ntXOT8bRr+YlR3GUf7mUdocu9f3Pqsy2qZo/gSyBDGvh5zhQkEKncktJi4LQmAElhOCpe2/uGHxSqPI"
                "3g5YDoZqQp751WeRzESIxgZRZzf6AUfA70S/gmZnx1PMKAQk9o/A1n0hDbyfgI5qyuGFOqHnYm807TWOM65l6XNp7jQIlU9hvE92xDt2JR4YoY"
                "+7PyNIfyEsdg1gO+s44HaVcqpmIlro6ZfoaQF4o6bjT3nRjKOiBNCHxYSWcjRqIrsxtd2D15a8ayAVjJSFK5T42n7gAm8ilz+XWU2LIHfij1zg"
                "YnRh5fwRJ5OzxuBtdnkhy+UTHfi/LeuZGjFgy6Pw8zgzpn2xmeYY/KUh4GwwPAKXi0l2jHjSwGYAVHNVlbjh7Zm2tj34L78l9uC6bHOfNWbPEK"
                "sXR3KWMJaQBgHDUlnbdG4qhYLgqBNGMKq11SWIbHDeA+8BzHYCuN1o7kw3BJotZporCAw3Mrpej/9OIal/F9AjL4zCq0g1uzRKOzy+iwsxLd+D"
                "4n8kMu4BMCYDkjSwtLWInvMDWLsE7iqOamh8lAAxkC4CbataYxGE/iYAJe5Mecw/PO955m55xeL+eHnMH8uKBrLEnvKBzK/q7BMCBkRsudJXmf"
                "HMpHOd0BCzikSLovFolOY7ZLHAFfOjmg4HP05lD+nVUxtb2hyTZaAeDRWV0xaWAqnXJITeS4B7lect+t40TXO/QsNpzDmedechl7JlruS0nswu"
                "IYhDTwBLuWHp5blQ7ieAZXRcSl4K3OY75TBX1gFZc1BfVWUH3DT51NRZ05XzGwKXm6kW3Dgy7iZpyBBCzgbSZxcHNDOtUN6Cv6RithCbLZlLjs"
                "TgN/o30SGoTJkgx84H165bI+J6mOjuOeD3zIwGooRliJm+KnwlIOzwoWke0dzLuxdQLM4HpOYvuItBetSLB0dtpgvSuhSlgR/ZmYU3a/xS5JSB"
                "BGYmvmEzqL/5i984UqSWJHVrusDvBCEttOmIN7unUWqGMC/bMItZXYghupd5IX1DGN8+hUctEAK3G6A+Nj7uLIFgHoyMOsdc6bAVZwDd0SRk4P"
                "yyA2OOublz2A+PnbsRs3Ejp2+gZnU1vctssmXR7GiQ4ruZPBWVYXFWuHMCUOGZ9yAwe5lBWXdC1FhmPIxFrIKgY3ikZFufzCLOtYy2FJ1/mddd"
                "3jHPjTAvg8ifP5mGWu4w/GRvNfQG9MU3FVZgr5PyDkwpwaI3rSNY6oQ4an2C2bziTLqJmshHBbhHuRThFPYiAL8IGv+WM+fyrhQO34FWknHByX"
                "6/R4EoNYmyVqTSSVr8hkU126J1lhzhnlMDYCafbDNsoQLqw8As513+L7kQiSOGhgJXrwrnNin5B/sH1L+y94ApjDgLJ2ZliJ38ZKzc15xDUl0Y"
                "+P48p8Eb+gY6GY6sq6rgzkz3zELC4sg3YdxBLnooOyUochxaNAmgZgaiThlhlvMRIHsypejYDPeIDtYq0jIs0D6c6W1EocwW3sVmilJQawGysI"
                "aAB+n1fHGIl9mOtc6CtGunWOQjXQcCXTeJvV7j0Xs3WijQ0Gw2RHTeDWbBWHHnzupu0VeleYrvAk7oyr0uiazg5YUqQkBjGTOt5nBpPdzrLy4o"
                "+VOJoGfOAdtsxh/lbiZBY7+Br4UTFi7ZYl74zfLkOGgCX0KSGaWYz79Ck8yzdAyHoGuTFbDFc6m7+T7hWTJQyWXrwbM6QoFv4l3iL7RRawIzFJ"
                "WyNzMuBQ6oF/5KrGpCROwnfO28A5+YJSDF9fXnIcLgLPJ6CeQ8uR4diHt5ukfyeUPsdK/oMe5TW9FbeRW3JsMMDnZo7nfOY6uTtDwCfsWEFTo5"
                "E4CnidzjnwNS0lRtZ3VpH1MksKj87Mjhvkmq6NURprwf5Gc3Lc1mElBrCckDFuxNHE7FO8mCyfZvbl5bxFZbKaaiMbGVuJmdOJHdiTpzgoO/e6"
                "yPisK67qC+FrCuecF8O3jg95mmu4iEs5okQvQi2PM6Ip4mHpwkzgdToW05xbv6pWw8Q8K2xao41+fy22vK5CPIm7WUjvvMxuJPZijivZ4bpC0i"
                "JJ7Mwx3MsaF+hfZF+6VjZcjMRWzCRkI/s3pciqtRWQkjg2FrcKLx8Yr0Q98Xnx9WzOyhVssXj0YDaQJgP8ndpcO8BgaM/tLv6GwJeMaeR+eFFz"
                "eVmbYSMAZwBvsW0bdEY6svxIXjbOdeR6bmJPere0Apa0M5RfxSL9U/QqYJspp1Y2Fv/P0q+p/bGS73QS8oesbrMNHngSVxbZBZR7LWcuMzknSe"
                "TASAzjJ7kLQBK1jGY9DfgEjM5fBHDC0vFknHtnuCVaY26N1WAlDqGBWXRqo9ZmPImbm7VA8rZYXZms25Q/8ruC3Ds8fspvi9W7EsfxpXuTNY2i"
                "a6vVGI8JwPRy9ucp+Y51jCClwSWeYd1GqzVKK8H2LEmXKSNlbcIKJb2j+7W10Lu6DZvz12gv8LX6pWrkK6U6/cQ8TUqBadUZDwaMQmUkhfIx8g"
                "hFVQ+6wJM4hI3NpJBcGxzHvpWfcVBkoTo39p3ilppgDcOq1rljJS4HPmVntVFLeJ+4s6r5K9qssEdZRzyY5ra6FJRsVmIIy5zauJxhla5XNzPC"
                "CwCYw/2cyRDaV7uvdFJJ+CIA17BfcimhYBB7M54Tii4kGYmBLHGkfSrfrWb3bAxgEKvSF1YtG+NJHEE6r7GwOTb4Ad0qqkgizfkdt0PFFpnETr"
                "wGbASWsFP1rC8G8DynpvukITe5tX4z4N9L5F/i7tFzK17crmECMIWtm2myHeWEzdUcU+2tkFiJc+PC1CfkjnLHYVv4/QE6UuTcgfuX/RtfaLXe"
                "rPikrJ01ROgus0w2PwOaAKNhCtROUzTUTEq+Fbvy1FzuB1pC+2ilss7ziM7UiP6FQihUKKOUrHzVl3tMSXylVau1ml7smB2sQZ/J0yM6wUzHM2"
                "GbwxdUiwciaYeCuamTEeroYDeSVmiKVup1LajknCsTSlqoi7XaLMbkML+mp/1SL+pJ01D6GLDW+rM8+XqpmkSarP8ZrdKVmqOUQnXXKTpWtZqn"
                "5/WYmdPKSUeP5QDWSJyNwYSSWaRFEqbN4ZMyuso8n+ismITh9cE4hQSEzIpWRd3f+zKwcYmxCg0WtkCysrkbuNpw8+N58bbHiZXU1raFYLoqxw"
                "LXyQlGeBgzz8wydXhYE5qwlSVV1uej9Qqu1mSOiAZoMEGbniO4u+SO/3sN40rNKrHA6+Jul5B6Tsld+KmaZlv4vbcB8L9tvXve9VU09vSsTNJI"
                "Vcnxd0hCV5gnsqND2+RDPBMwXFfLl9XcSkiFyj+xq5M7cm+imVNJ/GsJ8a1i933I/A+2rU95w5qA/TVOyMrXa9oUV3TYmJH0fmUTZluwu66SkN"
                "VnGlPF6NDS8XX9NVHbKpRVneoqZpbljb99bCYVPqC0A79nFho2ySmDo7WTfFlJNWr741eMpJ20gyQro0zbAChJ4aY4S8aEGG0tZGUUqqP2bfMY"
                "aCT1URchq6V6tTKLtyXTB+WehVtxAiE+MzKU1Y6bJAbWKFSoUA+Zubm1UDUAtO5A2ElueG1/vSkjyVdK7+vhTRIDt5SVldVCTFXtHStxPxBySx"
                "UXmkt943bMBWAmu6vNj6V3De7fkOYD+lX5+7ASh/IMl7WyxaZcYjuIv/IQO2lTHYJmGcSJtCJc/BNXkupmkxqOWAAAAABJRU5ErkJggg==")


class Wiki:
    # fn(kind, refs, size, any_page) -> {ref: address or None} of what the Quantum server knows (community.pics_find):
    # it looks each page up once for everyone. What it leaves out is asked of the wiki, as before.
    shared = None

    def __init__(self, cache_dir):
        self.dir = Path(cache_dir)
        self._pics = None

    def _ask_shared(self, kind, refs, size, any_page=False):
        if not self.shared or not refs:
            return {}
        try:
            got = self.shared(kind, refs, size, any_page) or {}
            return {r: got[r] or "" for r in refs if r in got and (got[r] is None or isinstance(got[r], str))}
        except Exception:
            return {}

    # ------------------------------------------------------------ pictures
    def _pic_cache(self):
        if self._pics is None:
            try:
                self._pics = json.loads((self.dir / "wiki_images.json").read_text(encoding="utf-8"))
            except Exception:
                self._pics = {}
        return self._pics

    # Pages whose picture isn't the thing itself: a person's armour or clothing with the same name as a
    # ship part ("Citadel" is both a shield generator and an armour set), or a page listing several things.
    WRONG_PAGE = re.compile(r"armou?r|helmet|undersuit|clothing|backpack|personal|fps|disambiguation|set index", re.I)
    PIC_CACHE_V = 2                                          # bump to look every picture up again
    MISS_RETRY = 2 * 86400                                   # look again for a page that had no picture
    PLACEHOLDER = re.compile(r"placeholder|no[_\- ]?image|image[_\- ]?needed", re.I)

    def pictures(self, refs, size=480, any_page=False):
        """{ref: image url or None} for many pages, fetching only the ones not cached yet. A page in an
        armour, clothing or disambiguation category is treated as having no picture, so a ship part that
        shares its name with something else shows "No picture yet" (and can be sent in) instead of the
        wrong thing. any_page skips that check (places: a station page can sit in an "FPS" category) and
        is cached apart from it."""
        cache = self._pic_cache()
        if cache.get("_v") != self.PIC_CACHE_V:
            cache.clear()
            cache["_v"] = self.PIC_CACHE_V
        tag = ("" if size == 480 else f"@{size}") + ("#any" if any_page else "")
        key = lambda t: t + tag
        titles = {ref: title_of(ref) for ref in refs if ref}
        # A page with no picture yet (a ship just added to the game, whose wiki page is still a stub) is
        # asked about again after MISS_RETRY, so its picture shows up by itself once the wiki has one.
        misses = cache.setdefault("_miss_at", {})
        now = time.time()
        todo = sorted({t for t in titles.values() if t and (key(t) not in cache or
                       (cache.get(key(t)) == "" and now - misses.get(key(t), 0) > self.MISS_RETRY))})
        asked = bool(todo)
        for t, pic in self._ask_shared("page", todo, size, any_page).items():
            cache[key(t)] = pic
            if pic:
                misses.pop(key(t), None)
            else:
                misses[key(t)] = now
            todo.remove(t)
        for i in range(0, len(todo), 50):
            batch = todo[i:i + 50]
            params = {"action": "query", "format": "json", "prop": "pageimages|categories",
                      "piprop": "thumbnail", "pithumbsize": size, "pilimit": 50, "cllimit": "max",
                      "redirects": 1, "titles": "|".join(batch)}
            alias, pages = {}, {}
            try:
                cont = {}
                for _ in range(20):                          # categories can come over several replies
                    data = _get(f"{PAGES_API}?{urllib.parse.urlencode({**params, **cont})}")
                    q = data.get("query", {})
                    for k in ("normalized", "redirects"):
                        for m in q.get(k, []):
                            alias[m["from"]] = m["to"]
                    for p in q.get("pages", {}).values():
                        got = pages.setdefault(p.get("title"), {"pic": "", "cats": []})
                        got["pic"] = got["pic"] or p.get("thumbnail", {}).get("source", "")
                        got["cats"] += [c.get("title", "") for c in p.get("categories", [])]
                    cont = data.get("continue") or {}
                    if not cont:
                        break
            except Exception:
                break                                       # offline: try again next time
            for t in batch:
                final = t
                for _ in range(3):
                    final = alias.get(final, final)
                pg = pages.get(final) or {}
                wrong = not any_page and any(self.WRONG_PAGE.search(c) for c in pg.get("cats", []))
                pic = pg.get("pic", "")
                if pic and self.PLACEHOLDER.search(pic):
                    pic = ""                                # the wiki's "no picture yet" stand-in
                cache[key(t)] = "" if wrong else pic
                if not cache[key(t)]:
                    misses[key(t)] = now
                else:
                    misses.pop(key(t), None)
        if asked:
            self.dir.mkdir(exist_ok=True)
            (self.dir / "wiki_images.json").write_text(json.dumps(cache), encoding="utf-8")
        return {ref: (cache.get(key(t)) or None) for ref, t in titles.items()}

    # ------------------------------------------------------------ paint (livery) pictures
    # A ship's paints are pictured on its wiki page and its series' Paints page ("Intrepid series/Paints"),
    # one file per paint, named after the ship and the paint: "Intrepid_Oblivion_in_space_-_Isometric.jpg",
    # "Intrepid_Epoque_landed_in_hangar_-_cropped.jpg". The files on those pages are listed once a week,
    # and a paint is matched to the file whose name has the paint's own words in it.
    PAINT_NOISE = {"livery", "liveries", "paint", "paints", "skin", "series", "mk", "the", "of", "and", "in", "edition"}
    FILE_NOISE = {"jpg", "jpeg", "png", "webp", "file", "isometric", "cropped", "space", "flying", "landed", "hangar",
                  "over", "in", "on", "at", "the", "with", "front", "rear", "side", "top", "view", "and"}

    def page_files(self, titles):
        """Every picture file on these wiki pages (missing pages are skipped). Cached for a week."""
        titles = [t for t in dict.fromkeys(titles) if t]
        if not titles:
            return []
        f = self.dir / "wiki_paint_files.json"
        try:
            cache = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            cache = {}
        key = "|".join(sorted(titles))
        hit = cache.get(key)
        if hit and time.time() - hit.get("at", 0) < 7 * 86400:
            return hit["files"]
        files, cont = [], {}
        try:
            for _ in range(10):
                q = {"action": "query", "format": "json", "prop": "images", "imlimit": "max", "redirects": 1,
                     "titles": "|".join(titles), **cont}
                data = _get(f"{PAGES_API}?{urllib.parse.urlencode(q)}")
                for pg in (data.get("query", {}).get("pages") or {}).values():
                    files += [i.get("title") for i in pg.get("images") or [] if i.get("title")]
                cont = data.get("continue") or {}
                if not cont:
                    break
        except Exception:
            return hit["files"] if hit else []           # offline: what we had
        files = list(dict.fromkeys(x for x in files if re.search(r"\.(jpe?g|png|webp)$", x, re.I)))
        cache[key] = {"files": files, "at": int(time.time())}
        self.dir.mkdir(exist_ok=True)
        f.write_text(json.dumps(cache), encoding="utf-8")
        return files

    @classmethod
    def _words(cls, text, noise):
        return [w for w in re.findall(r"[a-z0-9]+", str(text or "").lower()) if w not in noise]

    @staticmethod
    def _near(a, b):
        """Same word, allowing one letter's difference in longer words (the wiki's "Altar" for Altair)."""
        if a == b:
            return True
        s_, l_ = sorted((a, b), key=len)
        if len(s_) >= 4 and l_.startswith(s_):             # a shortened word: "Fest" for Festival
            return True
        if min(len(a), len(b)) < 5 or abs(len(a) - len(b)) > 1:
            return False
        if len(a) == len(b):
            return sum(x != y for x, y in zip(a, b)) <= 1
        s, l = (a, b) if len(a) < len(b) else (b, a)
        return any(l[:i] + l[i + 1:] == s for i in range(len(l)))

    def paint_file(self, paint, ship_words, files):
        """The file picturing this paint, from a ship's files, or None. Every word of the paint's own name
        (its name without the ship's and "Livery") must be in the file's name; a picture in space
        (isometric) beats one in a hangar."""
        mine = [w for w in self._words(paint, self.PAINT_NOISE) if w not in ship_words]
        if not mine:
            return None
        best, score = None, -1
        for fl in files:
            words = self._words(fl.split(":", 1)[-1].rsplit(".", 1)[0], set())
            if not all(any(self._near(m, w) for w in words) for m in mine):
                continue
            if ship_words and not any(w in words for w in ship_words):
                continue                                    # another ship's paint with the same name
            sc = 3 * ("isometric" in words) + 2 * ("space" in words) + ("cropped" not in words) \
                - 0.05 * len([w for w in words if w not in self.FILE_NOISE and w not in mine and w not in ship_words])
            if sc > score:
                best, score = fl, sc
        return best

    # Words in a paint picture's file name that describe the shot, not the paint: the paint's name is what
    # comes between the ship's name and the first of these ("Intrepid Foundation Festival flying over ...").
    SCENE_WORDS = {"in", "on", "at", "flying", "landed", "landing", "parked", "docked", "over", "near", "with",
                   "taking", "hovering", "above", "inside", "isometric", "cropped", "front", "rear", "side", "top",
                   "promo", "render", "screenshot", "concept", "ingame"}

    def paints_on_page(self, titles, ship_words):
        """Paint names pictured on a ship's Paints page(s) (the files' names, ship and scene words taken
        out): "File:Intrepid_Wavefront_in_space_-_Isometric.jpg" -> "Wavefront". Returns [(paint, file)]."""
        out = []
        for fl in self.page_files(titles):
            stem = fl.split(":", 1)[-1].rsplit(".", 1)[0].replace("_", " ")
            words = re.findall(r"[A-Za-z0-9']+", stem.split(" - ")[0])
            low = [w.lower() for w in words]
            if not any(w in ship_words for w in low):
                continue                                    # not a picture of this ship
            name = []
            for w, lw in zip(words, low):
                if lw in self.SCENE_WORDS:
                    break
                if lw not in ship_words and lw not in self.PAINT_NOISE:
                    name.append(w)
            if name and not re.fullmatch(r"(?i)(sc|icon|brand|logo|\d+)", name[0]):
                out.append((" ".join(name), fl))
        return out

    def file_urls(self, files, size=720):
        """{file title: picture url at that width}, cached on disk."""
        cache = self._pic_cache()
        files = [x for x in files if x]
        key = lambda x: f"{x}@file{size}"
        todo = [x for x in dict.fromkeys(files) if key(x) not in cache]
        asked = bool(todo)
        for x, u in self._ask_shared("file", todo, size).items():
            cache[key(x)] = u
            todo.remove(x)
        for i in range(0, len(todo), 50):
            batch = todo[i:i + 50]
            try:
                data = _get(f"{PAGES_API}?" + urllib.parse.urlencode(
                    {"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url", "iiurlwidth": size,
                     "titles": "|".join(batch)}))
            except Exception:
                break
            alias = {m["from"]: m["to"] for m in data.get("query", {}).get("normalized", [])}
            got = {}
            for pg in (data.get("query", {}).get("pages") or {}).values():
                ii = (pg.get("imageinfo") or [{}])[0]
                got[pg.get("title")] = ii.get("thumburl") or ii.get("url") or ""
            for x in batch:
                cache[key(x)] = got.get(alias.get(x, x), "")
        if asked:
            self.dir.mkdir(exist_ok=True)
            (self.dir / "wiki_images.json").write_text(json.dumps(cache), encoding="utf-8")
        return {x: cache.get(key(x)) or None for x in files}

    # ------------------------------------------------------------ manufacturer logos
    # The Star Citizen Wiki's brand icons (File:Sc-icon-brand-<code>.svg), for the Vehicles tab's
    # manufacturer list. Fetched once and kept for a month; shown as a mask, so the page colours them.
    # code -> the wiki file it's drawn from, or the picture itself for one the wiki doesn't have
    BRANDS = {**{b: f"File:Sc-icon-brand-{b}.svg" for b in ("aegs", "anvl", "xnaa", "argo", "banu", "cnou", "crus",
                                                             "drak", "espr", "gama", "glsn", "krig", "misc", "orig", "rsi")},
              "grey": "File:Sc-logo-greycat.svg", "greys": "File:Sc-logo-greys-market.svg",
              "mirai": "File:Sc-logo-mirai.svg", "tmbl": "File:Sc-logo-tumbril.svg",
              "vanduul": VANDUUL_LOGO}

    # Component makers, keyed "cmp:<name, lowercase letters and digits>". The wiki keeps their logos under a
    # few naming patterns ("ACOM - JP0907.svg", "Basilisk logo.jpg", "Comm-Link-WillsOp Logo 13a.jpg"), so
    # each has a list of likely file names, tried in order; the first that exists is used. Makers that are
    # also ship makers (Aegis, RSI, Gallenson…) use the ship icons above instead.
    COMPONENT_MAKERS = {
        "Behring": ["Behring Applied Technology", "Behring"], "Juno Starwerk": ["Juno Starwerk"],
        "Talon": ["Talon Shields", "Talon Shield", "Talon"], "Lightning Power Ltd.": ["Lightning Power Ltd.", "Lightning Power"],
        "Hurston Dynamics": ["Hurston Dynamics"], "Klaus & Werner": ["Klaus & Werner", "Klaus and Werner"],
        "Amon & Reese Co.": ["Amon & Reese", "Amon & Reese Co."], "GNP": ["Groupe Nouveau Paradigme", "GNP"],
        "Gorgon Defender Industries": ["Gorgon Defender Industries", "Gorgon Defender"],
        "Chimera Communications": ["Chimera Communications"], "WillsOp": ["WillsOp"], "Basilisk": ["Basilisk"],
        "J-Span": ["J-Span"], "Tyler Design & Tech": ["Tyler Design & Tech", "Tyler Design and Tech", "Tyler Design"], "ACOM": ["ACOM"],
        "Wen/Cassel Propulsion": ["Wen-Cassel Propulsion", "Wen Cassel Propulsion", "Wen-Cassel", "Wen Cassel"], "ArcCorp": ["ArcCorp"],
        "Seal Corporation": ["Seal Corporation"], "Apocalypse Arms": ["Apocalypse Arms"], "Sakura Sun": ["Sakura Sun"],
        "Wei-Tek": ["Wei-Tek"], "Tarsus": ["Tarsus"], "Ascension Astro": ["Ascension Astro"],
        "Thermyte Concern": ["Thermyte Concern"], "RAMP Corporation": ["RAMP Corporation", "RAMP"],
        "Blue Triangle Inc.": ["Blue Triangle Inc.", "Blue Triangle"], "Nav-E7 Gadgets": ["Nav-E7 Gadgets", "Nav-E7"],
        "Yorm": ["Yorm"], "Nova Pyrotechnica": ["Nova Pyrotechnica"], "Ace Astrogation": ["Ace Astrogation"],
        "KnightBridge Arms": ["KnightBridge Arms", "Knightbridge Arms"],
        "PH Associated Science and Development": ["Associated Sciences & Development", "Associated Science and Development"],
        "Kroneg": ["Kroneg"], "Joker Engineering": ["Joker Engineering"], "FireStorm Kinetics": ["FireStorm Kinetics"],
        "Preacher Armaments": ["Preacher Armaments"], "MaxOx": ["MaxOx"], "Hedeby Gunworks": ["Hedeby Gunworks"]}
    # Other file names the wiki is known to use for a few of them (pictures; made into a clean shape)
    COMPONENT_EXTRA = {
        "Behring": ["Behring Applied Technology.jpg", "Comm-Link-Behring Applied Technology2.jpg"],
        "Hurston Dynamics": ["Company-hurstondynamics1.jpg"], "Klaus & Werner": ["Comm-Link-Kandwlogo.png"],
        "GNP": ["CS SC GNP FINAL LOGO 01A-V2.jpg"], "Chimera Communications": ["Chimeracommunications logo.png"],
        "WillsOp": ["Comm-Link-WillsOp Logo 13a.jpg"], "Basilisk": ["Basilisk logo.jpg"],
        "Sakura Sun": ["CS SC SAKURA SUN COMP 01A.jpg"], "Blue Triangle Inc.": ["Bluetriangle logo.png"],
        "Ascension Astro": ["Ascension Astro.jpg"], "Apocalypse Arms": ["Apocalypse-Arms.jpg"],
        "Amon & Reese Co.": ["Amon & Reese.png"], "ACOM": ["ACOM.jpg"]}
    JP_SUFFIXES = (" - JP0907", " - JP0905", " - JP0904", " - JP0906", " - JP0908", " - JP0901", " - JP0704", " - JP0801", "", " logo")
    CMP_VERSION = 2          # bumped when the file names tried change: makers marked missing are looked up again

    @staticmethod
    def maker_key(name):
        return "cmp:" + re.sub(r"[^a-z0-9]", "", (name or "").lower())

    def _component_candidates(self):
        """{"cmp:<maker>": [file titles to try, best first]}"""
        out = {}
        for maker, names in self.COMPONENT_MAKERS.items():
            L = [f"File:{n}{suf}.svg" for n in names for suf in self.JP_SUFFIXES]
            L += [f"File:{x}" for x in self.COMPONENT_EXTRA.get(maker, [])]
            out[self.maker_key(maker)] = L
        return out

    def _component_logos(self, cache):
        """Logos for component makers: one batch of title lookups (50 at a time), then the first file
        that exists for each maker. Makers with none are remembered for a month, not asked again."""
        cands = self._component_candidates()
        logos, missing = dict(cache.get("cmp") or {}), dict(cache.get("cmp_missing") or {})
        if cache.get("cmp_v") != self.CMP_VERSION:
            missing = {}
        want = {k: L for k, L in cands.items() if k not in logos and time.time() - missing.get(k, 0) > 30 * 86400}
        if not want:
            return logos, missing
        titles = sorted({t for L in want.values() for t in L})
        urls, alias = {}, {}
        try:
            for i in range(0, len(titles), 50):
                q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url",
                                            "titles": "|".join(titles[i:i + 50])})
                data = _get(f"{PAGES_API}?{q}").get("query", {})
                alias.update({m["from"]: m["to"] for m in data.get("normalized", [])})
                urls.update({p.get("title"): (p.get("imageinfo") or [{}])[0].get("url")
                             for p in data.get("pages", {}).values() if p.get("imageinfo")})
        except Exception:
            return logos, missing                          # the wiki can't be reached: try again next time
        names = {self.maker_key(m): n for m, n in self.COMPONENT_MAKERS.items()}
        for k, L in want.items():
            got = None
            for t in L:
                url = urls.get(alias.get(t, t))
                if url:
                    got = self._logo_data(url)
                    if got:
                        break
            if not got:
                for url in self._search_logo_files(names.get(k) or []):
                    got = self._logo_data(url)
                    if got:
                        break
            if got:
                logos[k] = got
            else:
                missing[k] = time.time()
        return logos, missing

    # Personal-gear makers (armor, weapons, gadgets, clothing…) the wiki names in full or by code; their
    # logos are found the same way as the component makers', on demand (maker_logos).
    GEAR_MAKER_NAMES = {
        "cds": ["Clark Defense Systems", "CDS"], "clarkdefensesystems": ["Clark Defense Systems", "CDS"],
        "rrs": ["Roussimoff Rehabilitation Systems", "RRS"], "roussimoffrehabilitationsystems": ["Roussimoff Rehabilitation Systems", "RRS"],
        "ksar": ["Kastak Arms"], "kastakarms": ["Kastak Arms"], "behr": ["Behring Applied Technology", "Behring"],
        "gmni": ["Gemini"], "gemini": ["Gemini"], "lbco": ["Lightning Bolt Company", "Lightning Bolt Co."],
        "lightningboltcompany": ["Lightning Bolt Company", "Lightning Bolt Co."], "lightningboltco": ["Lightning Bolt Company", "Lightning Bolt Co."],
        "klwe": ["Klaus & Werner", "Klaus and Werner"], "hdgw": ["Hedeby Gunworks"], "apar": ["Apocalypse Arms"],
        "prar": ["Preacher Armaments"], "volt": ["V.O.L.T.", "VOLT"], "vervoltaiclasertechnology": ["V.O.L.T.", "VOLT"],
        "qrt": ["Quirinus Tech"], "quirinustech": ["Quirinus Tech"], "vgl": ["Virgil Limited", "Virgil Ltd", "Virgil"],
        "virgillimited": ["Virgil Limited", "Virgil Ltd", "Virgil"], "doomsday": ["Doomsday"], "grin": ["Greycat Industrial", "Greycat"],
        "greycatindustrial": ["Greycat Industrial", "Greycat"], "shubininterstellar": ["Shubin Interstellar", "Shubin"],
        "curelife": ["CureLife"], "tehachapi": ["Tehachapi"], "escarlimited": ["Escar Limited", "Escar"],
        "stegmans": ["Stegman's"], "fiore": ["Fiore"], "octagon": ["Octagon"], "derionmanufacturing": ["Derion"],
        "argoastronautics": ["Argo Astronautics"], "microidbattlegear": ["Microid Battle Gear", "MBG"], "mbg": ["Microid Battle Gear", "MBG"],
    }

    def maker_logos(self, makers):
        """{"cmp:<maker>": logo data URL} for makers the ship and component lists don't cover (armor,
        weapons, gadgets, clothing…), looked up when a tab first shows them. makers: [{name, code}].
        Kept with the other logos; a maker with no logo on the wiki is asked about again after a month."""
        import threading
        lock = self.__dict__.setdefault("_logo_lock", threading.Lock())
        f = self.dir / "brand_logos.json"
        with lock:
            try:
                cache = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                cache = {}
            cmp, missing = dict(cache.get("cmp") or {}), dict(cache.get("gear_missing") or {})
            want = {}
            for m in makers or []:
                name = (m.get("name") if isinstance(m, dict) else m) or ""
                code = (m.get("code") if isinstance(m, dict) else "") or ""
                k = self.maker_key(name)
                if not name or k == "cmp:" or k in cmp or time.time() - missing.get(k, 0) < 30 * 86400:
                    continue
                names = [name] + self.GEAR_MAKER_NAMES.get(k[4:], []) + self.GEAR_MAKER_NAMES.get(re.sub(r"[^a-z0-9]", "", code.lower()), [])
                names = [n for n in dict.fromkeys(n.strip() for n in names) if n]
                want[k] = names
                if len(want) >= 25:
                    break
            if not want:
                return {k: v for k, v in cmp.items() if k in {self.maker_key(m.get("name") if isinstance(m, dict) else m) for m in makers or []}}
        titles = sorted({f"File:{n}{suf}.svg" for L in want.values() for n in L for suf in self.JP_SUFFIXES}
                        | {f"File:{n} logo.png" for L in want.values() for n in L} | {f"File:{n}.png" for L in want.values() for n in L})
        urls, alias = {}, {}
        try:
            for i in range(0, len(titles), 50):
                q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url",
                                            "titles": "|".join(titles[i:i + 50])})
                data = _get(f"{PAGES_API}?{q}").get("query", {})
                alias.update({x["from"]: x["to"] for x in data.get("normalized", [])})
                urls.update({p.get("title"): (p.get("imageinfo") or [{}])[0].get("url")
                             for p in data.get("pages", {}).values() if p.get("imageinfo")})
        except Exception:
            return {}                                         # the wiki can't be reached: asked again next time
        page_imgs = self._page_logo_images([L[0] for L in want.values()])
        got = {}
        for k, names in want.items():
            logo = None
            for n in names:
                for t in [f"File:{n}{suf}.svg" for suf in self.JP_SUFFIXES] + [f"File:{n} logo.png", f"File:{n}.png"]:
                    u = urls.get(alias.get(t, t))
                    if u:
                        logo = self._logo_data(u)
                        if logo:
                            break
                if logo:
                    break
            if not logo:
                for u in self._search_logo_files(names):
                    logo = self._logo_data(u)
                    if logo:
                        break
            if not logo and page_imgs.get(names[0]):
                logo = self._logo_data(page_imgs[names[0]])
            if logo:
                got[k] = logo
            else:
                missing[k] = time.time()
        with lock:
            try:
                cache = json.loads(f.read_text(encoding="utf-8"))
            except Exception:
                cache = {}
            cache["cmp"] = {**(cache.get("cmp") or {}), **got}
            cache["gear_missing"] = {**(cache.get("gear_missing") or {}), **missing}
            self.dir.mkdir(exist_ok=True)
            f.write_text(json.dumps(cache), encoding="utf-8")
        return got

    def _page_logo_images(self, names):
        """The main picture of each maker's own wiki page, when it's a logo (an SVG, or "logo" in the name)."""
        out = {}
        try:
            for i in range(0, len(names), 40):
                q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "pageimages", "piprop": "original",
                                            "redirects": 1, "titles": "|".join(names[i:i + 40])})
                data = _get(f"{PAGES_API}?{q}").get("query", {})
                back = {x["to"]: x["from"] for x in (data.get("redirects") or []) + (data.get("normalized") or [])}
                for p in data.get("pages", {}).values():
                    u = (p.get("original") or {}).get("source")
                    if u and (u.lower().split("?")[0].endswith(".svg") or "logo" in u.lower()):
                        t = p.get("title")
                        out[back.get(t, t)] = u
        except Exception:
            pass
        return out

    def _search_logo_files(self, names):
        """Logo files on the wiki whose name starts with the maker's name, best first: the vector logos
        (" - JP0907.svg" and the like), then any SVG, then pictures with "logo" in the name."""
        found = []
        for n in names[:3]:
            try:
                q = urllib.parse.urlencode({"action": "query", "format": "json", "list": "allimages", "aiprefix": n.replace(" ", "_"),
                                            "ailimit": 50, "aiprop": "url|mime"})
                found += _get(f"{PAGES_API}?{q}").get("query", {}).get("allimages", [])
            except Exception:
                continue
        def rank(f):
            t, mime = (f.get("name") or "").lower(), f.get("mime") or ""
            return (0 if " - jp" in t.replace("_", " ") and mime.endswith("svg+xml") else 1 if mime.endswith("svg+xml")
                    else 2 if "logo" in t else 9)
        return [f["url"] for f in sorted(found, key=rank) if f.get("url") and rank(f) < 9]

    def _logo_data(self, url):
        """A logo file as a data: URL the page can use as a mask: SVG as it is, pictures made into a shape."""
        import base64
        try:
            with netcache.fetch(urllib.request.Request(url, headers=UA), timeout=20) as r:
                raw = r.read(1024 * 1024)
        except Exception:
            return None
        if b"<svg" in raw[:4096]:
            return "data:image/svg+xml;base64," + base64.b64encode(raw).decode("ascii")
        if raw[:8] == b"\x89PNG\r\n\x1a\n" or raw[:3] == b"\xff\xd8\xff":
            png = self._png_mask(raw)
            return "data:image/png;base64," + base64.b64encode(png).decode("ascii") if png else None
        return None

    def brand_logos(self):
        """{code: the icon as a data: URL (SVG, or PNG for a direct link)} for every one that could be fetched."""
        f = self.dir / "brand_logos.json"
        try:
            cache = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            cache = {}
        if cache.get("v") != 2:                           # PNGs saved before they were turned into clean masks
            cache["logos"] = {k: v for k, v in (cache.get("logos") or {}).items() if not v.startswith("data:image/png")}
            cache["at"] = 0
        if cache.get("at", 0) > time.time() - 30 * 86400 and all(b in cache.get("logos", {}) for b in self.BRANDS) \
                and cache.get("cmp_at", 0) > time.time() - 30 * 86400 and cache.get("cmp_v") == self.CMP_VERSION:
            return {**cache["logos"], **(cache.get("cmp") or {})}
        logos = dict(cache.get("logos") or {})
        try:
            files = [t for b, t in self.BRANDS.items() if b not in logos and t.startswith("File:")]
            urls, alias = {}, {}
            if files:
                q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url",
                                            "titles": "|".join(files)})
                data = _get(f"{PAGES_API}?{q}").get("query", {})
                alias = {m["from"]: m["to"] for m in data.get("normalized", [])}
                urls = {p.get("title"): (p.get("imageinfo") or [{}])[0].get("url") for p in data.get("pages", {}).values()}
        except Exception:
            urls, alias = {}, {}                          # the wiki can't be reached: tried again next time
        import base64
        for b, t in self.BRANDS.items():
            if b in logos:
                continue
            if t.startswith("data:"):                     # built in
                logos[b] = t
                continue
            url = urls.get(alias.get(t, t)) or next(
                (u for k, u in urls.items() if k and k.lower().replace(" ", "-") == t.lower()), None)
            if not url:
                continue
            try:
                with netcache.fetch(urllib.request.Request(url, headers=UA), timeout=20) as r:
                    raw = r.read(1024 * 1024)
            except Exception:
                continue                                  # tried again next time
            kind = "svg+xml" if b"<svg" in raw[:4096] else "png" if raw[:8] == b"\x89PNG\r\n\x1a\n" else None
            if kind == "png":
                raw = self._png_mask(raw)
            if kind and raw:
                logos[b] = f"data:image/{kind};base64," + base64.b64encode(raw).decode("ascii")
        cmp, missing = self._component_logos(cache)
        if logos or cmp:
            self.dir.mkdir(exist_ok=True)
            done = all(k in cmp or k in missing for k in self._component_candidates())
            f.write_text(json.dumps({"v": 2, "at": time.time() if len(logos) == len(self.BRANDS) else 0, "logos": logos,
                                     "cmp": cmp, "cmp_missing": missing, "cmp_at": time.time() if done else 0,
                                     "cmp_v": self.CMP_VERSION, "gear_missing": cache.get("gear_missing") or {}}),
                         encoding="utf-8")
        return {**logos, **cmp}

    @staticmethod
    def _png_mask(raw):
        """A picture logo (PNG) made into a clean shape for the page to colour: what differs from the
        background becomes the logo, the background becomes see-through, trimmed and at most 256 px.
        A logo that's already see-through around it keeps its own shape. None if it can't be read."""
        try:
            from PIL import Image
            import io
            im = Image.open(io.BytesIO(raw)).convert("RGBA")
            im.thumbnail((512, 512))
            w, h = im.size
            px = im.load()
            alpha = im.getchannel("A")
            clear = sum(1 for a in alpha.getdata() if a < 40)
            if clear < w * h * 0.05:                      # an opaque background: work the shape out from colour
                corners = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
                bg = [sum(c[i] for c in corners) / 4 for i in range(3)]
                mask = Image.new("L", (w, h))
                mp = mask.load()
                for y in range(h):
                    for x in range(w):
                        r, g, b, _ = px[x, y]
                        d = ((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2) ** 0.5
                        mp[x, y] = max(0, min(255, int((d - 24) * 3)))
                alpha = mask
            out = Image.new("RGBA", (w, h), (255, 255, 255, 0))
            out.putalpha(alpha)
            box = alpha.point(lambda a: 255 if a > 30 else 0).getbbox()
            if not box:
                return None
            out = out.crop(box)
            out.thumbnail((256, 256))
            buf = io.BytesIO()
            out.save(buf, "PNG", optimize=True)
            return buf.getvalue()
        except Exception:
            return None

    # ------------------------------------------------------------ descriptions
    def summary(self, ref):
        """The opening paragraph(s) of a Star Citizen Wiki page, as plain text (cached a week).
        Uses the TextExtracts API; if the wiki doesn't offer it, the page's first section with
        the markup stripped."""
        title = title_of(ref)
        if not title:
            return None
        f = self.dir / "wiki_text.json"
        try:
            cache = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            cache = {}
        hit = cache.get(title)
        if hit and time.time() - hit.get("at", 0) < 7 * 86400:
            return hit.get("text") or None
        text = None
        try:
            q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "extracts", "exintro": 1,
                                        "explaintext": 1, "redirects": 1, "titles": title})
            pages = _get(f"{PAGES_API}?{q}").get("query", {}).get("pages", {})
            text = next((p.get("extract") for p in pages.values() if p.get("extract")), None)
            if not text:
                q = urllib.parse.urlencode({"action": "parse", "format": "json", "prop": "text", "section": 0,
                                            "redirects": 1, "disabletoc": 1, "page": title})
                html = _get(f"{PAGES_API}?{q}").get("parse", {}).get("text", {}).get("*", "")
                paras = re.findall(r"<p>(.*?)</p>", html, re.S)
                text = "\n\n".join(t for t in (re.sub(r"\s+", " ", re.sub(r"<[^>]+>|\[\d+\]", "", p)).strip()
                                                 for p in paras) if len(t) > 40)
        except Exception:
            return hit.get("text") if hit else None             # offline: whatever we had
        import html as _h
        text = _h.unescape(text or "").strip()
        text = re.sub(r"\n{3,}", "\n\n", text)[:1500] or None
        cache[title] = {"text": text, "at": int(time.time())}
        self.dir.mkdir(exist_ok=True)
        f.write_text(json.dumps(cache), encoding="utf-8")
        return text

    # ------------------------------------------------------------ items
    def item(self, uuid=None, name=None):
        """One component's full record (stats), by Star Citizen uuid, else by name. Kept until the wiki has a
        new game version, and used for as long as the wiki can't be reached."""
        kept = None
        for key, url in ((uuid, f"https://api.star-citizen.wiki/api/items/{uuid}"),
                         (name, "https://api.star-citizen.wiki/api/items?" + urllib.parse.urlencode({"filter[name]": name or ""}))):
            if not key:
                continue
            f = self.dir / f"wiki_item3_{re.sub(r'[^A-Za-z0-9_-]+', '_', str(key))[:80]}.json"
            have, ok = netcache.wiki_saved(f)
            if ok and have:
                return have
            try:
                data = _get(url).get("data")
            except Exception as e:
                if not netcache.gone(e):
                    kept = kept or have
                continue
            if isinstance(data, list):
                # Only an exact name match: taking the first result gave some components another
                # item's numbers.
                same = [d for d in data if (d.get("name") or "").lower() == (name or "").lower()]
                # the wiki lists test copies under the same name (Mining_Laser_GRIN_Arbor_S1_Test_Active_1 before the
                # real Arbor MH1): the real one first
                same.sort(key=lambda d: bool(re.search(r"(?i)_test|template|_ai_|placeholder", d.get("class_name") or "")))
                data = same[0] if same else None
            if data:
                self.dir.mkdir(exist_ok=True)
                f.write_text(json.dumps(data), encoding="utf-8")
                return data
        return kept

    # ------------------------------------------------------------ items by kind
    # The Star Citizen Wiki's own blocks of numbers per kind of part; flattened into rows for the
    # Components tab when the game-file numbers don't have the part.
    STAT_BLOCKS = ("mining_laser", "mining_module", "flight_controller", "cooler", "power_plant", "radar",
                   "quantum_drive", "shield", "vehicle_weapon")
    SKIP_STATS = {"uuid", "class_name", "type", "name", "description", "modifiers", "ports", "tags", "states"}

    @classmethod
    def stat_rows(cls, d, limit=24):
        """[[label, value], ...] from the wiki's blocks of numbers for a part (two levels deep)."""
        rows = []

        def label(k):
            t = k.replace("_", " ").strip()
            t = t[:1].upper() + t[1:]
            return re.sub(r"\b[Ee]m\b", "EM", re.sub(r"\b[Ii]r\b", "IR", t))

        def add(prefix, key, v):
            if isinstance(v, bool) or v is None or v == "" or key in cls.SKIP_STATS:
                return
            if isinstance(v, (int, float)):
                v = round(v, 3) if isinstance(v, float) else v
            elif not isinstance(v, str) or len(v) > 40:
                return
            rows.append([label(f"{prefix} {key}".strip()), v])
        for block in cls.STAT_BLOCKS:
            b = d.get(block)
            if not isinstance(b, dict):
                continue
            for k, v in b.items():
                if isinstance(v, dict):
                    for k2, v2 in v.items():
                        if not isinstance(v2, (dict, list)):
                            add(k if k not in ("values", "data") else "", k2, v2)
                else:
                    add("", k, v)
        mods = (d.get("mining_laser") or {}).get("modifiers") if isinstance(d.get("mining_laser"), dict) else None
        if isinstance(mods, (list, dict)):
            for m in (mods.values() if isinstance(mods, dict) else mods):
                if isinstance(m, dict) and (m.get("name") or m.get("display_name")) and m.get("value") is not None:
                    rows.append([str(m.get("display_name") or m.get("name")), m["value"]])
        seen, out = set(), []
        for r in rows:
            if r[0] not in seen:
                seen.add(r[0])
                out.append(r)
        return out[:limit]

    def items_of_type(self, wtype, max_pages=40):
        """Every part of one kind on the Star Citizen Wiki ("WeaponMining", "FlightController", "Cooler"...),
        trimmed to what the Components tab needs. Kept until the wiki has a new game version; an old copy is used if the wiki can't
        be reached."""
        f = self.dir / f"wiki_type_{re.sub(r'[^A-Za-z0-9_-]+', '_', wtype)}.json"
        old = None
        if f.exists():
            try:
                old = json.loads(f.read_text(encoding="utf-8"))
                if old and netcache.wiki_fresh(f.stat().st_mtime, prices=True):
                    return old
            except Exception:
                old = None
        out, page = [], 1
        try:
            while page <= max_pages:
                url = "https://api.star-citizen.wiki/api/items?" + urllib.parse.urlencode(
                    {"filter[type]": wtype, "page[number]": page, "page[size]": 100})
                r = _get(url, timeout=30)
                data = r.get("data") or []
                for d in data:
                    if (d.get("type") or wtype) != wtype:
                        continue
                    mk = d.get("manufacturer")
                    prices = ((d.get("uex_prices") or {}).get("purchase") or []) if isinstance(d.get("uex_prices"), dict) else []
                    imgs = d.get("images") or []
                    out.append({"uuid": d.get("uuid"), "name": d.get("name"), "class_name": d.get("class_name") or "",
                                "size": d.get("size"), "grade": d.get("grade"), "class": d.get("class"),
                                "maker": (mk.get("name") if isinstance(mk, dict) else mk) or "",
                                "base": bool(d.get("is_base_variant")), "web_url": d.get("web_url") or d.get("link"),
                                "image": (imgs[0].get("url") if imgs and isinstance(imgs[0], dict) else None),
                                "stats": self.stat_rows(d),
                                "prices": [{"terminal_id": p.get("terminal_id"), "terminal": p.get("terminal_name"),
                                            "price": p.get("price_buy"), "updated": p.get("date_updated"),
                                            "where": (p.get("starmap_location") or {}).get("name"),
                                            "system": (p.get("starmap_location") or {}).get("star_system_name")}
                                           for p in prices if isinstance(p, dict) and p.get("price_buy")]})
                last = (r.get("meta") or {}).get("last_page") or page
                if not data or page >= last:
                    break
                page += 1
        except Exception:
            if old is not None:
                return old
            raise
        self.dir.mkdir(exist_ok=True)
        f.write_text(json.dumps(out), encoding="utf-8")
        return out

    # ------------------------------------------------------------ ship loadouts
    def vehicle_summary(self, wait=False):
        """{key: {medical_beds, medical_tier, cargo}} for every ship on the wiki, keyed by uuid, name and slug
        (lowercase), from the wiki's vehicle list. Kept until the wiki has a new game version; when it's missing or old it's fetched in the
        background, and the cached copy is returned meanwhile (wait=True: fetched right away the first time,
        when there's no copy at all)."""
        f = self.dir / "wiki_vehicle_summary.json"
        try:
            cached = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            cached = None
        stale = not cached or not netcache.wiki_fresh(f.stat().st_mtime)

        def fetch():
            out, page = {}, 1
            while page <= 30:
                try:
                    # both paging styles: the API's own (page, limit) and JSON:API's (page[number], page[size])
                    rows = _get(VEHICLE_API.rstrip("/") + f"?page={page}&limit=100&page%5Bsize%5D=100&page%5Bnumber%5D={page}",
                                timeout=60).get("data") or []
                except Exception:
                    return                                   # offline: keep what's cached
                before = len(out)
                for d in rows:
                    beds = (d.get("seating") or {}).get("medical_beds")
                    n = sum(v for v in beds.values() if isinstance(v, (int, float))) if isinstance(beds, dict) \
                        else beds if isinstance(beds, (int, float)) else 0
                    rec = {"medical_beds": n, "medical_tier": d.get("max_medical_tier"), "cargo": d.get("cargo_capacity") or 0,
                           "ready": _flight_ready(d),
                           "uuid": d.get("uuid")}                    # for the cargo planner's per-ship grids
                    for k in (d.get("uuid"), d.get("name"), d.get("slug"), d.get("shipmatrix_name")):
                        if k:
                            out[str(k).lower()] = rec
                if not rows or len(out) == before:          # paging ignored (same page again) or done
                    break
                page += 1
            if out:
                self.dir.mkdir(exist_ok=True)
                f.write_text(json.dumps(out), encoding="utf-8")
                self._summary = out
        if stale and not getattr(self, "_summary_busy", False):
            if wait and cached is None:                       # nothing at all yet: worth the one-time wait
                fetch()
            else:
                self._summary_busy = True
                import threading

                def bg():
                    try:
                        fetch()
                    finally:
                        self._summary_busy = False
                threading.Thread(target=bg, daemon=True).start()
        return getattr(self, "_summary", None) or cached or {}

    def vehicle(self, keys):
        """A ship's record: its slots, speeds and cargo from Quantum's own game data (gamefiles.Vehicles,
        when the app has set self.files), with the wiki's record adding the rest. When the wiki can't be
        reached, the game data's record alone, so the loadout editor still works."""
        files = getattr(self, "files", None)
        mine = files.lookup(keys) if files else None
        try:
            wiki = self._wiki_vehicle(keys)
        except Exception:
            wiki = None
        if mine:
            return gamefiles.merge_vehicle(files.wiki_record(mine, getattr(self, "part_info", None)), wiki)
        return wiki

    def _wiki_vehicle(self, keys):
        """The wiki's record for a ship, trying each identifier (uuid, name, slug) in turn. Kept like item()."""
        kept = None
        for key in [k for k in keys if k]:
            f = self.dir / f"wiki_vehicle_{re.sub(r'[^A-Za-z0-9_-]+', '_', str(key))[:80]}.json"
            have, ok = netcache.wiki_saved(f)
            if ok and have:
                return have
            try:
                data = _get(VEHICLE_API + urllib.parse.quote(str(key)) + "?include=ports", timeout=30).get("data")
            except Exception as e:
                if not netcache.gone(e):
                    kept = kept or have
                continue
            if data:
                self.dir.mkdir(exist_ok=True)
                f.write_text(json.dumps(data), encoding="utf-8")
                return data
        return kept

    @staticmethod
    def loadout(v):
        """Swappable slots with their stock items, and headline stats, from a wiki vehicle record."""
        slots = []

        def item_info(it):
            it = it or {}
            name = it.get("name") or ""
            return None if not name or "PLACEHOLDER" in name else {
                "name": name, "grade": it.get("grade"), "class": it.get("class"), "size": it.get("size"),
                "maker": (it.get("manufacturer") or {}).get("name"), "uuid": it.get("uuid"),
                "class_name": it.get("class_name") or "",
                "stats": item_stats(it)}

        def rack(p, here, kids, under):
            """A missile rack's own slot, then its missiles', each knowing its rack (My Fleet swaps and fills them by it)."""
            eq = p.get("equipped_item") or {}
            stock, n = item_info(eq), len(slots)
            sl = {"port": here, "type": "MissileLauncher", "label": SLOT_TYPES["MissileLauncher"][0], "where": under,
                  "size": (p.get("sizes") or {}).get("max") or eq.get("size"), "stock": stock}
            slots.append(sl)
            walk(kids, here, under or (p.get("category_label") or ""))
            mine = [s for s in slots[n + 1:] if s["type"] == "Missile"]
            for m in mine:
                m["rack"], m["rack_name"] = here, (stock or {}).get("name") or ""
            if stock:                                       # what it holds: its missile slots, else what its name says
                sizes = [m["size"] for m in mine if m.get("size")]
                spec = {"missiles": len(mine), **({"missile_size": max(sizes)} if sizes else {})} if mine \
                    else rack_spec(eq.get("name"), eq.get("class_name"))
                stock["stats"] = {**(stock.get("stats") or {}), **spec}

        def walk(ports, path, under=""):
            for p in ports or []:
                typ = p.get("type") or ""
                here = f"{path}/{p.get('name')}" if path else p.get("name")
                kids = p.get("ports") or []
                eq = p.get("equipped_item") or {}
                kind = typ or (eq.get("type") or "")
                if kind in FIXED_TYPES or re.search(r"lifesupport|controller_flight", f"{p.get('name')} {eq.get('class_name') or ''}", re.I):
                    kind = kind if kind in FIXED_TYPES else ("LifeSupportGenerator" if "life" in (p.get("name") or "").lower()
                                                            else "FlightController")
                    fixed.append({"port": here, "type": kind, "label": FIXED_TYPES[kind], "size": eq.get("size"),
                                  "where": "", "fixed": True, "stock": item_info(eq) or {"name": FIXED_TYPES[kind]}})
                    continue
                # A port's own type, or (a bare hardpoint) what's fitted in it: mining lasers, salvage heads, ore pods
                # (by what's fitted, not the port's type: a laser sits straight on an arm port typed "UtilityTurret"
                # or "ToolArm" in the game files, and the port's type came first here, so it was never a slot)
                if typ not in SLOT_TYPES and (eq.get("type") or "") in WORK_TYPES:
                    typ = eq["type"]
                elif typ not in SLOT_TYPES and kind in WORK_TYPES:
                    typ = kind
                if typ == "Container" and not ORE_POD.search(f"{p.get('name') or ''} {eq.get('class_name') or ''}"):
                    typ = ""                                # a cargo grid, not an ore pod
                if typ == "Container" and STORED_POD.search(f"{p.get('name') or ''} {eq.get('class_name') or ''}"):
                    continue                                # a spare pod stowed folded on the ship, not one in use
                if typ == "MissileLauncher" and p.get("editable"):
                    rack(p, here, kids, under)
                    continue
                if typ in SLOT_TYPES and (p.get("editable") or typ in ALWAYS_SLOTS):
                    size = (p.get("sizes") or {}).get("max") or (p.get("equipped_item") or {}).get("size")
                    slots.append({"port": here, "type": typ, "label": SLOT_TYPES[typ][0], "size": size,
                                  "where": under, "stock": item_info(p.get("equipped_item"))})
                    if typ == "QuantumDrive":               # the jump module sits on the quantum drive
                        walk([k for k in kids if (k.get("type") or (k.get("equipped_item") or {}).get("type")) == "JumpDrive"],
                             here, under)
                    elif typ == "WeaponMining":             # its mining module slots sit on the laser
                        walk([k for k in kids if (k.get("type") or (k.get("equipped_item") or {}).get("type")) == "MiningModifier"],
                             here, under)
                    elif typ == "SalvageHead":              # and a salvage head's scraper modules on the head
                        walk([k for k in kids if (k.get("type") or (k.get("equipped_item") or {}).get("type")) == "SalvageModifier"],
                             here, under)
                    continue                                # a gun's barrel etc. aren't separate slots
                if kids:
                    walk(kids, here, under or (p.get("category_label") or ""))

        fixed = []
        walk(v.get("ports"), "")
        # The same hardpoint listed twice: the game files also list a ship's parts under the power relay that feeds
        # them (the Prospector's four ore pods under hardpoint_relay_cockpit as well as on their own), and walking
        # both gave it eight. A copy under a relay is dropped when the same hardpoint, with the same part, is listed
        # elsewhere. (Only relays: missile racks and turrets reuse their ports' names, missile_01_attach on each rack.)
        def key(sl):
            return (sl["port"].rsplit("/", 1)[-1].lower(), sl["type"], ((sl.get("stock") or {}).get("name") or "").lower())
        outside = {key(sl) for sl in slots if "relay" not in sl["port"].lower()}
        slots = [sl for sl in slots if "relay" not in sl["port"].lower() or key(sl) not in outside]
        # The wiki's vehicle records don't always list the jump module: every ship with a quantum drive
        # has one the size of its drive, so it's added when missing.
        if not any(s["type"] == "JumpDrive" for s in slots):
            qd = next((s for s in slots if s["type"] == "QuantumDrive"), None)
            stock = stock_jump_module(qd["size"]) if qd else None
            if stock:
                slots.append({"port": f"{qd['port']}/jump_module", "type": "JumpDrive", "label": SLOT_TYPES["JumpDrive"][0],
                              "size": qd["size"], "where": qd.get("where") or "", "stock": stock})
        for s in slots:                                     # a listed one without numbers gets the table's
            if s["type"] == "JumpDrive" and s.get("stock") and not (s["stock"].get("stats") or {}).get("jump_tune"):
                ref = stock_jump_module(s.get("size"))
                hit = next((m for m in JUMP_MODULES.values() if m["name"].lower() == s["stock"]["name"].lower()), None) or ref
                if hit:
                    s["stock"]["stats"] = {**(s["stock"].get("stats") or {}), **hit["stats"]}
        slots.sort(key=lambda s: (ORDER.index(s["type"]), -(s["size"] or 0), s["port"]))
        sp, q, sh, w = v.get("speed") or {}, v.get("quantum") or {}, v.get("shield") or {}, v.get("weaponry") or {}
        sig = v.get("signature") or {}
        stats = {"scm": sp.get("scm"), "max": sp.get("max"), "dps": w.get("pilot_dps"),
                 "shield_regen": sh.get("regeneration"),
                 "missile_dmg": w.get("total_missile_damage"), "shield": sh.get("hp") or v.get("shield_hp"),
                 "hull": v.get("health"), "qt_speed": q.get("quantum_speed"), "qt_range": q.get("quantum_range"),
                 "ir": sig.get("ir_shields") or (v.get("emission") or {}).get("ir"),
                 "em": sig.get("em_shields") or (v.get("emission") or {}).get("em_idle"),
                 "cs": v.get("cross_section_max"), "cargo": v.get("cargo_capacity"),
                 "crew": (v.get("crew") or {}).get("min")}
        return {"name": v.get("game_name") or v.get("name"), "slots": slots, "fixed": fixed, "stats": stats,
                "armor": armor_signal(v)}


def armor_signal(v):
    """The hull armor's signature multipliers from a wiki vehicle record: {"em": x, "ir": y}, 1.0 where
    missing. Stealth hulls are below 1 (less EM/IR), heavy armor above. The game multiplies the ship's
    EM and IR by these after adding up its parts, the same as ScDataDumper's EmissionAggregator."""
    a = (v or {}).get("armor") or {}
    sm = a.get("signal_multiplier") or a.get("signal_multipliers") or {}

    def pick(new, old):
        x = sm.get(new) if isinstance(sm, dict) else None
        x = a.get(old) if x is None else x
        return float(x) if isinstance(x, (int, float)) and x > 0 else 1.0
    return {"em": pick("electromagnetic", "signal_electromagnetic"), "ir": pick("infrared", "signal_infrared")}


# Apply the hull armor's EM/IR multipliers to the estimate. Erkul applies them too; if a ship you
# calibrated against Erkul drifts after this, set it to False and compare.
APPLY_ARMOR_SIGNAL = True


def _dig(d, *path):
    for k in path:
        if not isinstance(d, dict):
            return None
        d = d.get(k)
    return d


def flight_speeds(it):
    """(scm, max) speed in m/s from a wiki item record of a flight controller or flight blade; the field
    names are searched for, as the wiki's layout for these has changed between versions."""
    found = {}

    def walk(d, depth=0):
        if not isinstance(d, dict) or depth > 4:
            return
        for k, v in d.items():
            kl = k.lower()
            if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
                if "scm" in kl and "speed" in kl and "boost" not in kl and "scm" not in found:
                    found["scm"] = v
                elif kl in ("max_speed", "maximum_speed", "max", "speed_max") and "max" not in found:
                    found["max"] = v
                elif kl == "scm" and "scm" not in found:
                    found["scm"] = v
            elif isinstance(v, dict):
                walk(v, depth + 1)
    walk((it or {}).get("flight_controller") or (it or {}).get("ifcs") or {})
    return found.get("scm"), found.get("max")


def item_stats(it):
    """The numbers that matter for a component, from a wiki item record (field names from the wiki API)."""
    it = it or {}
    vw = it.get("vehicle_weapon") or {}
    dmg = vw.get("damage") or {}
    modes = vw.get("modes") or [{}]
    out = {
        "dps": dmg.get("burst") or (modes[0] or {}).get("damage_per_second"),
        "sustained": dmg.get("sustained_60s"),
        "alpha": dmg.get("alpha_total"),
        "range": vw.get("range"),
        "missile": _dig(it, "missile", "damage_total"),
        "shield_hp": _dig(it, "shield", "max_health"),
        "shield_regen": _dig(it, "shield", "regen_rate"),
        "qt_speed": _dig(it, "quantum_drive", "standard_jump", "drive_speed") or _dig(it, "quantum_drive", "drive_speed"),
        "qt_spool": _dig(it, "quantum_drive", "standard_jump", "spool_up_time"),
        "qt_cooldown": _dig(it, "quantum_drive", "standard_jump", "cooldown_time"),
        "cooling": _dig(it, "cooler", "coolant_segment_generation"),
        "power": _dig(it, "resource_network", "generation", "power"),
        "em": _dig(it, "emission", "em_max"),
        "ir": _dig(it, "emission", "ir"),
        # The 4.x resource network (Erkul's Power Management works from these): EM at a part's fewest pips, the
        # coolant it uses at its fewest and most pips, and a plant's coolant use at full output
        "em_min": _dig(it, "emission", "em_min"),
        "coolant_min": _dig(it, "resource_network", "usage", "coolant", "min"),
        "coolant_use": _dig(it, "resource_network", "usage", "coolant", "max"),
    }
    out = {k: v for k, v in out.items() if isinstance(v, (int, float)) and v}
    out.update(work_stats(it))                     # (a laser's, a module's, a salvage head's: see WORK_BLOCKS)
    # A cooler's output by pips: [(from pip, x output)], e.g. Low 1 = 0.70, Standard 2 = 0.85, High 3 = 1.00
    for st_ in _dig(it, "resource_network", "states") or []:
        if isinstance(st_, dict) and str(st_.get("name") or "").lower() == "online":
            pr = [(r.get("start"), r.get("modifier")) for r in st_.get("power_ranges") or [] if isinstance(r, dict)]
            pr = [(int(a), float(b)) for a, b in pr if isinstance(a, (int, float)) and isinstance(b, (int, float))]
            if pr:
                out["power_ranges"] = sorted(pr)
    return out


# Mining lasers and modules, salvage heads and scrapers, ore pods: what matters is their own work numbers, not grade
# or EM. From the wiki's item record, e.g. an Arbor MH1's mining_laser block: laser_power {min 117, max 2340},
# module_slots 1, optimal_range 60, maximum_range 180, extraction_throughput 1850 and a modifier_map of percentages
# (resistance +25, laser_instability -35, optimal_charge_window_size +40, inert_materials -30, all_charge_rates +30).
# Kept as "w_<name>" (numbers) and "wp_<name>" (percent modifiers), so the page knows which they are.
WORK_BLOCKS = ("mining_laser", "mining_module", "mining_modifier", "salvage", "salvage_head", "salvage_modifier",
               "tractor_beam", "cargo", "container", "inventory")
WORK_SKIP = {"throttle_lerp_speed", "throttle_minimum", "collection_point_radius", "power_transfer", "uuid", "type",
             "name", "size", "class_name", "mining_laser_power", "extraction_laser_power"}


def _pct(v):
    try:
        return float(str(v).replace("%", "").strip())
    except (TypeError, ValueError):
        return None


def work_stats(rec):
    """{w_<name>: number, wp_<name>: percent} from a wiki item record's work blocks (see WORK_BLOCKS)."""
    out = {}
    wm = (rec or {}).get("weapon_modifier")
    if isinstance(wm, dict) and isinstance(wm.get("salvage"), dict):          # a scraper module (SalvageModifier)
        for k, v in wm["salvage"].items():
            if isinstance(v, (int, float)) and not isinstance(v, bool) and v:
                out["w_" + k] = v
    for blk in WORK_BLOCKS:
        b = (rec or {}).get(blk)
        if not isinstance(b, dict):
            continue
        for k, v in b.items():
            if k in WORK_SKIP:
                continue
            if k in ("modifier_map", "modifiers"):
                items = v.items() if isinstance(v, dict) else [((m or {}).get("name"), (m or {}).get("value")) for m in v or []
                                                                   if isinstance(m, dict)]
                for name, val in items:
                    x = _pct(val)
                    if name and x is not None and x != 0:
                        out["wp_" + re.sub(r"[^a-z0-9]+", "_", str(name).lower()).strip("_")] = x
            elif isinstance(v, bool):
                continue
            elif isinstance(v, (int, float)):
                if v:
                    out["w_" + k] = v
            elif isinstance(v, dict):
                lo, hi = v.get("min", v.get("minimum")), v.get("max", v.get("maximum"))
                if isinstance(hi, (int, float)) and hi:
                    out["w_" + k + "_max"] = hi
                if isinstance(lo, (int, float)) and lo and lo != hi:
                    out["w_" + k + "_min"] = lo
                if lo is None and hi is None:          # a block of plain numbers: one level down
                    for k2, v2 in v.items():
                        if isinstance(v2, (int, float)) and not isinstance(v2, bool) and v2 and k2 not in WORK_SKIP:
                            out[f"w_{k}_{k2}"] = v2
    # An ore pod's capacity. The wiki's record disagrees with itself (MISC Ore Pod: resource_container 0 SCU, dimension
    # 2 SCU, its description's "Capacity: 8 SCU"): the description's figure first, which is the right one in game
    cap = None
    for dd in (rec or {}).get("description_data") or []:
        if isinstance(dd, dict) and str(dd.get("name") or "").lower() == "capacity":
            m = re.search(r"([\d.,]+)\s*SCU", str(dd.get("value") or ""), re.I)
            if m:
                cap = float(m.group(1).replace(",", ""))
    if not cap:
        c = ((rec or {}).get("resource_container") or {}).get("capacity") or {}
        cap = c.get("scu") if isinstance(c, dict) and isinstance(c.get("scu"), (int, float)) and c.get("scu") > 0 else None
    if cap:
        out["w_capacity_scu"] = cap
    return out


WORK_SLOTS = ("WeaponMining", "MiningModifier", "SalvageHead", "SalvageModifier", "Container", "TractorBeam")


def _cap_key(st):
    """An ore pod's capacity number among its work stats (the wiki's container/inventory block), or None."""
    return next((k for k in (st or {}) if k.startswith("w_") and re.search(r"scu|capacity", k)), None)


def work_ship(slots, fitted=True):
    """A mining or salvage ship's work numbers from its slots, stock (fitted=False) or as fitted:
    mining_power (the lasers' top power, added up), mining_power_min, mining_range (best optimal range),
    mining_max_range, extraction (added up), module_slots (added up), ore_scu (the ore pods, added up), and the mining
    modifiers (instability, resistance, charge window...) the lasers and their modules add up to, as wp_* (percent)."""
    out = {}

    def st_of(sl):
        if fitted and sl.get("fitted"):
            return sl.get("fitted_stats") or {}
        return (sl.get("stock") or {}).get("stats") or {}
    for sl in slots:
        t, st = sl.get("type"), st_of(sl)
        if t == "WeaponMining":
            for k, nk, how in (("w_laser_power_max", "mining_power", "sum"), ("w_laser_power_min", "mining_power_min", "sum"),
                               ("w_optimal_range", "mining_range", "max"), ("w_maximum_range", "mining_max_range", "max"),
                               ("w_extraction_throughput", "extraction", "sum"), ("w_module_slots", "module_slots", "sum")):
                v = st.get(k)
                if isinstance(v, (int, float)):
                    out[nk] = (out.get(nk, 0) + v) if how == "sum" else max(out.get(nk, v), v)
        if t in ("WeaponMining", "MiningModifier"):
            for k, v in st.items():
                if k.startswith("wp_") and isinstance(v, (int, float)):
                    out[k] = round(out.get(k, 0) + v, 2)
        if t == "Container":
            k = _cap_key(st)
            if k:
                out["ore_scu"] = round(out.get("ore_scu", 0) + st[k], 3)
        if t == "SalvageModifier":                 # the scraper modules fitted: their best of each
            for k, nk in (("w_salvage_speed_multiplier", "salvage_speed"), ("w_radius_multiplier", "salvage_radius"),
                          ("w_extraction_efficiency", "salvage_efficiency")):
                v = st.get(k)
                if isinstance(v, (int, float)):
                    out[nk] = max(out.get(nk, v), v)
    return out


# Extra numbers from the wiki's item record that the game-file stats (component_stats.json) don't carry yet
NETWORK_KEYS = ("em_min", "coolant_min", "coolant_use", "power_ranges", "cooling")


# Ship stats that follow from components: (ship stat, item stat, how it combines)
SHIP_FROM_ITEMS = [("dps", "dps", "sum"), ("missile_dmg", "missile", "sum"), ("shield", "shield_hp", "sum"),
                   ("shield_regen", "shield_regen", "sum"), ("qt_speed", "qt_speed", "max")]
# EM/IR are handled separately in apply_swaps (scaled from the ship's own stock signature).


def apply_swaps(stats, slots):
    """Ship stats with your swaps: for each swapped slot, the stock component's number is taken out and
    the fitted one's put in. A number either side doesn't have is left alone rather than counted as zero
    (that turned a missing EM reading into "EM 0"). Quantum speed is the drive's own.
    Returns (new stats, {stat: change})."""
    new, delta = dict(stats), {}
    for ship_k, item_k, how in SHIP_FROM_ITEMS:
        d, best_now, any_change = 0, None, False
        for sl in slots:
            stock_v = ((sl.get("stock") or {}).get("stats") or {}).get(item_k)
            if sl.get("fitted"):
                now_v = (sl.get("fitted_stats") or {}).get(item_k)
                if stock_v is not None and now_v is not None:
                    d += now_v - stock_v
                    any_change = True
                elif stock_v is None and now_v is not None and how == "sum":
                    d += now_v                       # slot was empty in stock
                    any_change = True
            else:
                now_v = stock_v
            if now_v is not None:
                best_now = now_v if best_now is None else max(best_now, now_v)
        if not any_change or not d:
            continue
        if how == "max":
            d = (best_now or 0) - (new.get(ship_k) or 0)
            new[ship_k] = best_now
        else:
            new[ship_k] = max(0, (new.get(ship_k) or 0) + d)
        if d:
            delta[ship_k] = d
    return new, delta


class GameData:
    """Component numbers from the game files (component_stats.json, made by build_component_stats.py),
    by game UUID, with a name+size fallback. Preferred over the wiki for anything it has."""
    def __init__(self, *paths):
        """paths: copies to choose from (the server's download, a local rebuild, the one in the installer).
        The newest by its "generated" time is used, so a copy uploaded after a patch beats the installer's."""
        self.items, self.generated, self.by_name = {}, None, {}
        best = None
        for path in paths:
            raw = self._read(path)
            if raw and (best is None or str(raw.get("generated") or "") > str(best.get("generated") or "")):
                best = raw
        self._use(best or {})

    @staticmethod
    def _read(path):
        try:
            raw = json.loads(Path(path).read_text(encoding="utf-8"))
            return raw if isinstance(raw.get("items"), dict) and raw["items"] else None
        except Exception:
            return None

    def _use(self, raw):
        items = raw.get("items", {})
        if not any(x.get("type") == "JumpDrive" for x in items.values()):     # not in the game files yet
            items = {**items, **{u: dict(m) for u, m in JUMP_MODULES.items()}}
        by_name = {}
        for uid, it in items.items():
            by_name.setdefault(((it.get("name") or "").lower().strip(), it.get("size")), uid)
            by_name.setdefault(((it.get("name") or "").lower().strip(), None), uid)
        # swapped in whole, so a lookup running on another thread sees the old set or the new one, never half
        self.items, self.by_name, self.generated = items, by_name, raw.get("generated")

    def update_from(self, path):
        """Use the copy at path if it's newer than the one in use. True when it was."""
        raw = self._read(path)
        if raw and str(raw.get("generated") or "") > str(self.generated or ""):
            self._use(raw)
            return True
        return False

    def find(self, uuid=None, name=None, size=None):
        if uuid and uuid in self.items:
            return dict(self.items[uuid], uuid=uuid)
        key = (str(name or "").lower().strip(), size)
        uid = self.by_name.get(key) or self.by_name.get((key[0], None))
        return dict(self.items[uid], uuid=uid) if uid else None

    def stats(self, uuid=None, name=None, size=None):
        """A part's numbers, with its power data (power_use, power_min, priority, coolant_make) when known."""
        it = self.find(uuid, name, size)
        if not it:
            return None
        out = dict(it["stats"])
        for k, v in (it.get("power") or {}).items():
            if k in ("power_use", "power_min", "priority", "coolant_make", "power_make"):
                out[k] = v
        return out

    def of_kind(self, slot_type, size, ground=False):
        """Every component of a slot's kind and size. Ground-vehicle missiles only for ground vehicles,
        and only those for them."""
        return [dict(it, uuid=uid) for uid, it in self.items.items()
                if it.get("type") == slot_type and (not size or it.get("size") == size)
                and (slot_type != "Missile" or bool(it.get("ground")) == bool(ground))]


# Cooling demand per pip in use, for parts with no coolant numbers of their own: fitted to Erkul readings of an
# Intrepid and a Cutlass Red (~1.46 cooling/s per pip at full power). The 4.x resource network gives each part its
# coolant use (min at its fewest pips, max at its most; a power plant uses about one per pip it makes), and Erkul
# works from those: with them, the need is worked out part by part instead (NETWORK_MODEL). That's also why 1.46
# fitted: plant coolant (≈ the pips in use) + the parts' own (≈ their pips, coolers none) ≈ 1.5 x the pips in use.
COOLANT_PER_PIP = 1.46
COOLANT_BASE = 0.0
NETWORK_MODEL = True          # use the parts' own coolant use, EM ranges and cooler power states when known
NET_COOLANT_PER_PIP = 1.0     # a part with no coolant numbers, in that model (the plant's own share is counted apart)
WEAPONS = "weapons"                                   # the ship's weapon power pool (one bar, like Erkul)
# Order Erkul's Auto tops parts up in, after everyone has their minimum. Coolers are switched on only
# as many as the cooling needs. Matches Erkul on the Intrepid and the Cutlass Red.
FILL_ORDER = ["weapons", "Shield", "Radar", "QuantumDrive", "FlightController", "LifeSupportGenerator"]


def _pstats(sl, fitted=True):
    return (sl.get("fitted_stats") if fitted and sl.get("fitted") else (sl.get("stock") or {}).get("stats")) or {}


def part_max_pips(sl, fitted=True):
    """Most pips a part takes: its power use from the game files (radar 5, quantum drive 2…), at least 1."""
    st = _pstats(sl, fitted)
    return max(1, int(round(st.get("power_use") or st.get("power_draw") or 1)))


def part_min_pips(sl, fitted=True):
    """Fewest pips it runs on: power use x its minimum fraction (Aspis 4 x 0.75 = 3), at least 1."""
    st = _pstats(sl, fitted)
    mx = part_max_pips(sl, fitted)
    frac = st.get("power_min")
    return mx if frac is None else max(1, min(mx, int(-(-round(mx * frac, 6) // 1))))


def weapon_pool(slots, fitted=True):
    """The guns share one power pool: its size is their power use added up and rounded up (four guns
    on a Cutlass Red, 0.1+0.1+1+1 = 3 pips; the Intrepid's one Deadbolt, 1 pip)."""
    guns = [sl for sl in slots if sl.get("type") == "WeaponGun"]
    if not guns:
        return 0
    total = sum((_pstats(sl, fitted).get("power_use") or _pstats(sl, fitted).get("power_draw") or 0) for sl in guns)
    return max(1, int(-(-round(total, 6) // 1)))


def _wanted(t, mode):
    if t in ("Missile", "PowerPlant", "WeaponGun"):
        return False
    return not ((mode == "nav" and t in (WEAPONS, "Shield")) or (mode != "nav" and t == "QuantumDrive"))


def allocate(parts, gen, mode, overrides, fitted=True, pool=0):
    """Erkul-style Auto. Every part the mode uses gets its minimum; coolers are switched on one at a
    time until they cover the cooling needed; then what's left tops parts up in FILL_ORDER. Pips you've
    set on a part are kept. parts: slots + fixed parts (+ the weapon pool as port "weapons")."""
    info = {}
    for sl in parts:
        t = sl.get("type")
        if sl.get("port") == WEAPONS:
            info[WEAPONS] = {"t": WEAPONS, "max": pool, "min": 1, "sl": sl}
        elif t not in ("Missile", "PowerPlant", "WeaponGun"):
            info[sl["port"]] = {"t": t, "max": part_max_pips(sl, fitted), "min": part_min_pips(sl, fitted), "sl": sl}
    alloc, free = {}, gen
    # Pips you set are kept, except on systems the flight mode switches off, as in the game: in SCM the
    # quantum drive takes no power; in NAV the weapons and shields take none.
    off = {p for p, i in info.items() if i["t"] != "Cooler" and not _wanted(i["t"], mode)}
    for port, i in info.items():
        if port in overrides and port not in off:
            alloc[port] = max(0, min(i["max"], int(overrides[port])))
            free -= alloc[port]
    for port in off:
        alloc[port] = 0
    auto = {p: i for p, i in info.items() if p not in overrides and p not in off}
    users = [p for p, i in auto.items() if i["t"] != "Cooler" and _wanted(i["t"], mode)]
    for p in users:                                             # minimums
        alloc[p] = min(auto[p]["min"], max(0, free))
        free -= alloc[p]
    coolers = [p for p, i in auto.items() if i["t"] == "Cooler"]
    for p in coolers:
        alloc[p] = 0
    made_by_hand = sum(_pstats(info[p]["sl"], fitted).get("coolant_make") or 0
                       for p in info if p in overrides and info[p]["t"] == "Cooler" and alloc.get(p))
    for p in sorted(coolers, key=lambda p: -(_pstats(auto[p]["sl"], fitted).get("coolant_make") or 0)):
        in_use = sum(alloc.values())
        made = made_by_hand + sum(_pstats(auto[c]["sl"], fitted).get("coolant_make") or 0 for c in coolers if alloc[c])
        # cooling needed once this pass is done: everything at full, roughly the pips the plant makes
        need = COOLANT_BASE + COOLANT_PER_PIP * min(gen, max(in_use, gen))
        if made >= need and made > 0:
            break
        alloc[p] = min(auto[p]["max"], max(0, free))
        free -= alloc[p]
    for typ in FILL_ORDER:                                      # top up
        for p in users:
            if auto[p]["t"] == typ:
                extra = min(auto[p]["max"] - alloc[p], max(0, free))
                alloc[p] += extra
                free -= extra
    for p in info:
        alloc.setdefault(p, 0)
    return alloc, info


def _lerp_pips(lo, hi, p, pmin, pmax):
    """A value that goes from lo at a part's fewest pips to hi at its most (EM, coolant use). 0 when off."""
    if not p:
        return 0.0
    if pmax <= pmin:
        return float(hi)
    f = max(0.0, min(1.0, (p - pmin) / (pmax - pmin)))
    return float(lo) + (float(hi) - float(lo)) * f


def _state_mod(st, p):
    """A cooler's output multiplier at p pips, from its power states (Low/Standard/High). 1 when unknown."""
    pr = st.get("power_ranges")
    if not pr or not p:
        return 1.0 if p else 0.0
    m = pr[0][1]
    for start, mod in pr:
        if p >= start:
            m = mod
    return m


def _part_coolant(st, p, pmin, pmax):
    """Coolant a part uses at p pips, from its own numbers (None when it has none)."""
    hi = st.get("coolant_use")
    if hi is None:
        return None
    lo = st.get("coolant_min")
    return _lerp_pips(hi if lo is None else lo, hi, p, pmin, pmax)


def signatures(slots, fitted=True, pips=None, mode="scm", cooling=None, parts=None, fixed=None, armor=None):
    """Ship EM and IR, estimated the way Erkul's Power Management works them out:
      pips: Erkul-style Auto (allocate) or your own, from the power plants' output
      EM = power plant EM x (pips in use / pips made) + each part's EM x (its pips / its most pips);
           the guns share one weapon pool (their EM x pool pips / pool size)
      IR = IR of the coolers switched on x cooling in use
      cooling in use = pips in use x COOLANT_PER_PIP / output of the coolers switched on (unless typed)
    Life support takes its pips; its EM isn't added (Erkul's readings fit better without it).
    Both totals are then multiplied by the hull armor's signal multipliers (armor_signal), if given.
    Returns totals and each part's pips."""
    overrides = parts or {}
    every = list(slots) + list(fixed or [])
    gen = sum(_pstats(sl, fitted).get("power") or _pstats(sl, fitted).get("power_make") or 0
              for sl in slots if sl.get("type") == "PowerPlant")
    pool = weapon_pool(slots, fitted)
    consumers = [sl for sl in every if sl.get("type") not in ("Missile", "PowerPlant", "WeaponGun", "JumpDrive")]
    if pool:
        consumers.append({"port": WEAPONS, "type": WEAPONS})
    alloc, info = allocate(consumers, gen, mode, overrides, fitted, pool)
    used = min(gen, sum(alloc.values()))
    share = (used / gen) if gen else 1
    on_coolers = [sl for sl in slots if sl.get("type") == "Cooler" and alloc.get(sl.get("port"))]
    net = NETWORK_MODEL and any(_pstats(sl, fitted).get("coolant_use") is not None for sl in every
                                if sl.get("type") not in ("Cooler", "Missile"))
    if net:
        # each cooler's output at its pips (its power states: Low 0.70, Standard 0.85, High 1.00…)
        cool_make = sum((_pstats(sl, fitted).get("coolant_make") or _pstats(sl, fitted).get("cooling") or 0)
                        * _state_mod(_pstats(sl, fitted), alloc.get(sl.get("port"), 0)) for sl in on_coolers)
    else:
        cool_make = sum(_pstats(sl, fitted).get("coolant_make") or 0 for sl in on_coolers)
    auto_cool = cooling is None
    if auto_cool:
        if net:
            need, guns_cool = 0.0, 0.0
            for sl in every:
                st, t, p_ = _pstats(sl, fitted), sl.get("type"), sl.get("port")
                if t in ("Missile", "Cooler", "JumpDrive"):
                    continue
                if t == "PowerPlant":                  # a plant's coolant follows the share of its output in use
                    cu = st.get("coolant_use")
                    need += (cu if cu is not None else (st.get("power") or st.get("power_make") or 0)) * share
                elif t == "WeaponGun":
                    guns_cool += st.get("coolant_use") or 0
                else:
                    i = info.get(p_) or {}
                    c = _part_coolant(st, alloc.get(p_, 0), i.get("min", 1), i.get("max", 1))
                    need += c if c is not None else NET_COOLANT_PER_PIP * alloc.get(p_, 0)
            if pool:
                need += (guns_cool or NET_COOLANT_PER_PIP * pool) * alloc.get(WEAPONS, 0) / pool
            cooling = min(100, round(need / cool_make * 100)) if cool_make else 100
        else:
            cooling = min(100, round((COOLANT_BASE + used * COOLANT_PER_PIP) / cool_make * 100)) if cool_make else 100
    em = ir = 0.0
    per = {p: {"pips": alloc.get(p, 0), "max": i["max"], "min": i["min"], "auto": p not in overrides}
           for p, i in info.items()}
    for sl in every:
        st, t = _pstats(sl, fitted), sl.get("type")
        if t == "Missile":
            continue
        if t == "PowerPlant":
            em += (st.get("em") or 0) * share
        elif t == "WeaponGun":
            em += (st.get("em") or 0) * (alloc.get(WEAPONS, 0) / pool if pool else 0)
        elif t != "LifeSupportGenerator":
            p = sl.get("port")
            i = info.get(p, {})
            if NETWORK_MODEL and st.get("em_min") is not None and st.get("em"):
                # the game's EM range: em_min at its fewest pips up to em at its most (a shield on 2 of 3 pips is
                # at its minimum, not two thirds of its maximum)
                em += _lerp_pips(min(st["em_min"], st["em"]), st["em"], alloc.get(p, 0), i.get("min", 1), i.get("max", 1))
            else:
                em += (st.get("em") or 0) * alloc.get(p, 0) / max(1, i.get("max", 1))
            if t == "Cooler" and alloc.get(p):
                ir += (st.get("ir") or 0) * max(0, min(100, cooling)) / 100
    if APPLY_ARMOR_SIGNAL and armor:
        em *= armor.get("em", 1.0)
        ir *= armor.get("ir", 1.0)
    return {"em": em, "ir": ir, "pips_gen": gen, "pips_used": used, "parts": per,
            "cooling": cooling, "cooling_auto": auto_cool, "cool_make": round(cool_make, 1), "pool": pool,
            "model": "network" if net else "fitted"}
