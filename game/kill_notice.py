"""Death notice: "YOU WERE KILLED BY <name>" drawn over the game for a few seconds when you die.

The same kind of window as the location clock (city_clock.CityClock: borderless, click-through, always on top,
Pillow-drawn in Orbitron with a soft glow), only shown while Star Citizen is the active window. What it says comes
from Game.log (gamelog.death_cause: who the game credits, the weapon or damage, the ship you lost) and telemetry's
death event (the moment it happens, before the log line is read).

    notice = KillNotice(font_dir)
    notice.show({"title": "You were killed by", "name": "SomePirate", "sub": "Gatling // Ballistic"})
    notice.hide()
"""
import os

from game import city_clock

AVAILABLE = city_clock.AVAILABLE
MODES = ("off", "5", "10", "15", "30")          # seconds it stays up after you die
POSITIONS = city_clock.POSITIONS
SIZES = city_clock.SIZES
COLORS = city_clock.COLORS
# The designs (Settings > Death Notice Overlay shows a picture of each):
#   full     Big: headline, name, and the weapon or ship        compact  Big: headline and name only
#   line     Simple: "NAME killed you"                          feed     Kill feed: NAME [weapon] YOU, as a feed strip
#   banner   a game-style bar: a coloured KILLED BY tag, the name, and what with
#   card     a small corner card (a kill-cam card): who and what with, with the bounty hunters' skull
STYLES = ("full", "compact", "line", "feed", "banner", "card")
# What it says besides the name. The log knows the weapon for kills on foot, but weapons aren't shown for now (they'll
# come back as icons); for a ship kill it knows the ship you lost (not what the killer flew):
#   name     the name only (default)          ship     and "destroyed your <ship>" when your ship was destroyed
DETAILS = ("name", "ship")
ITEMS = ("name", "icon")                         # (kept for old settings; the weapon / ship icons aren't drawn yet)
OPACITIES = city_clock.OPACITIES


# The bounty hunters' skull from the Missions icons (ui/js/missions.js MI_KIND_ICON.bounty, the same one the map pins
# where you died with), on a 50x50 grid. The card's icon tile shows it.
SKULL_PATH = ("m43 32.1-8.3 5.4-6.1-2.6.1-5.4 12.5-2.9 2.1-.7-1.1-6.8-1.3-.1 1.6-10-.1-1.4c-2.6-2.8-5.5-5.1-8.4-6C30.1.3 25 0 "
              "25 0s-5.1.3-8.9 1.6c-2.9.9-5.7 3.2-8.4 6L7.6 9l1.6 10-1.5.1-1 6.8 2 .8 12.5 2.9.1 5.4-6.1 2.6L7 32.2l-1.4 "
              "4.9 6.1 6.8 4 1.1 3 4.9h12.6l3-4.9 4-1.1 6.1-6.8-1.4-5zM28.4 43h-6.9l-.8-1.8 2.3-3.9h4l2.3 3.9-.9 1.8z")
_skull_polys = None


def _svg_polys(path, steps=12):
    """An SVG path's subpaths as point lists (M L H V C S Z, absolute or relative; curves flattened)."""
    import re
    toks = re.findall(r"[MmLlHhVvCcSsZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?", path)
    polys, cur, x, y, sx, sy, cmd, i, lc = [], [], 0.0, 0.0, 0.0, 0.0, "M", 0, None

    def num():
        nonlocal i
        i += 1
        return float(toks[i - 1])

    def curve(p1, p2, p3):
        nonlocal x, y
        for k in range(1, steps + 1):
            t = k / steps
            u = 1 - t
            cur.append((u ** 3 * x + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
                        u ** 3 * y + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1]))
        x, y = p3
    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
            if cmd in "Zz":
                if cur:
                    polys.append(cur)
                cur, x, y, lc = [], sx, sy, None
                continue
        rel, C = cmd.islower(), cmd.upper()
        ox, oy = (x, y) if rel else (0.0, 0.0)
        if C == "M":
            if cur:
                polys.append(cur)
            x, y = ox + num(), oy + num()
            sx, sy, cur, lc = x, y, [(x, y)], None
            cmd = "l" if rel else "L"               # (further pairs are lines)
        elif C == "L":
            x, y = ox + num(), oy + num()
            cur.append((x, y)); lc = None
        elif C == "H":
            x = (x if rel else 0.0) + num()
            cur.append((x, y)); lc = None
        elif C == "V":
            y = (y if rel else 0.0) + num()
            cur.append((x, y)); lc = None
        elif C == "C":
            p1 = (ox + num(), oy + num()); p2 = (ox + num(), oy + num()); p3 = (ox + num(), oy + num())
            curve(p1, p2, p3); lc = p2
        elif C == "S":
            p1 = (2 * x - lc[0], 2 * y - lc[1]) if lc else (x, y)
            p2 = (ox + num(), oy + num()); p3 = (ox + num(), oy + num())
            curve(p1, p2, p3); lc = p2
        else:
            i += 1
    if cur:
        polys.append(cur)
    return polys


def _skull(img, cx, cy, size, col):
    """The bounty skull, size px tall, centred on (cx, cy), filled with col (even-odd, so the jaw's notch is cut out)."""
    global _skull_polys
    from PIL import Image, ImageDraw, ImageChops
    if _skull_polys is None:
        _skull_polys = _svg_polys(SKULL_PATH)
    ss, n = 4, max(1, int(round(size)))             # drawn 4x and scaled down, for smooth edges
    mask = Image.new("L", (n * ss, n * ss), 0)
    for poly in _skull_polys:
        m = Image.new("L", mask.size, 0)
        ImageDraw.Draw(m).polygon([(px * n * ss / 50, py * n * ss / 50) for px, py in poly], fill=255)
        mask = ImageChops.difference(mask, m)
    mask = mask.resize((n, n), Image.LANCZOS)
    img.paste(Image.new("RGBA", (n, n), col), (int(round(cx - n / 2)), int(round(cy - n / 2))), mask)


def death_text(cause):
    """{title, name, sub} for what the log says killed you (gamelog.death_cause), or a plain "You died"."""
    c = cause or {}
    by, how = c.get("by"), c.get("how")
    if by:
        kind = "weapon" if how == "killed" else "ship"
        item = c.get("weapon") if how == "killed" else c.get("ship")
        extra = c.get("damage") if how == "killed" else (c.get("reason_text") or c.get("reason"))
        return {"title": "You were killed by", "name": by, "sub": "  //  ".join(str(x) for x in (item, extra) if x),
                "killer": by, "weapon": item, "kind": kind, "item": item, "extra": extra}
    if how == "ship destroyed":
        return {"title": "Ship destroyed", "name": c.get("ship") or "Your ship", "sub": c.get("reason_text") or c.get("reason") or "",
                "kind": "ship"}
    return {"title": "You died", "name": (c.get("damage") or "").replace("_", " ") or "", "sub": c.get("weapon") or ""}


def shape(info, detail="name"):
    """The notice's info with only the details chosen in Settings (DETAILS). Never the weapon (for now): with "ship",
    a ship kill says "Destroyed your <ship>". A death with nobody to name says just "You died" / "Ship destroyed"."""
    info = dict(info or {})
    detail = detail if detail in DETAILS else "name"
    ship = info.get("item") if info.get("kind") == "ship" else None
    if not info.get("killer"):
        info["sub"] = ""
        if info.get("kind") != "ship":
            info["name"] = ""                         # (not the damage type: just "You died")
        return info
    info.update(weapon=None, extra=None, item=ship if detail == "ship" else None)
    info["sub"] = f"Destroyed your {ship}" if (detail == "ship" and ship) else ""
    return info


def _icon(d, kind, cx, cy, r, col, scale):
    """A small line icon: crosshair (a weapon), a ship's delta (a ship), or a skull (just died)."""
    w = max(1, int(2 * scale))
    if kind == "weapon":
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=col, width=w)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            d.line((cx + dx * r * 0.35, cy + dy * r * 0.35, cx + dx * r * 1.35, cy + dy * r * 1.35), fill=col, width=w)
        d.ellipse((cx - w, cy - w, cx + w, cy + w), fill=col)
    elif kind == "ship":
        d.polygon([(cx + r * 1.3, cy), (cx - r, cy - r * 0.9), (cx - r * 0.45, cy), (cx - r, cy + r * 0.9)], outline=col, fill=None, width=w)
    else:
        d.ellipse((cx - r * 0.9, cy - r, cx + r * 0.9, cy + r * 0.55), outline=col, width=w)
        d.rectangle((cx - r * 0.45, cy + r * 0.4, cx + r * 0.45, cy + r), outline=col, width=w)
        for ex in (-0.38, 0.38):
            d.ellipse((cx + ex * r - r * 0.2, cy - r * 0.3, cx + ex * r + r * 0.2, cy + r * 0.05), fill=col)


def render(info, font_dir, scale=1.0, color="red", style="full", detail="name", item="name"):
    """The notice picture (premultiplied-alpha RGBA, Pillow Image) for {"title", "name", "sub"}."""
    main, accent, glow_rgb = COLORS.get(color) or COLORS["red"]
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
    info = shape(info, "name" if style == "compact" else detail)
    if style in ("line", "feed"):
        return _render_short(info, font_dir, scale, main, accent, glow_rgb, style, item)
    if style in ("banner", "card"):
        return _render_panel(info, font_dir, scale, glow_rgb, accent, style, item)

    def font(weight, size):
        try:
            return ImageFont.truetype(str(os.path.join(font_dir, f"Orbitron-{weight}.ttf")), max(8, int(size * scale)))
        except OSError:
            return ImageFont.load_default()

    f_title, f_name, f_sub = font(500, 17), font(700, 44), font(500, 14)
    name = str(info.get("name") or "").strip()
    lines = [(str(info.get("title") or "You died").upper(), f_title, 0.36, accent)]
    if name:
        lines.append((name.upper() if len(name) <= 28 else name[:27].upper() + "…", f_name, 0.08, (255, 255, 255) if color in ("white",) else main))
    if style == "full" and info.get("sub"):
        lines.append((str(info["sub"]).upper()[:60], f_sub, 0.28, accent))

    def spaced_width(text, f, track):
        return sum(f.getlength(ch) for ch in text) + track * f.size * max(0, len(text) - 1)

    pad, gap = int(28 * scale), int(10 * scale)
    widths = [spaced_width(t, f, tr) for t, f, tr, _ in lines]
    heights = [f.getbbox("HG09")[3] for _, f, _, _ in lines]
    rule = int(60 * scale)                          # the thin lines either side of the headline
    w = int(max(widths[0] + 2 * (rule + gap * 2), *widths[1:], 1) + pad * 2)
    h = int(sum(heights) + gap * (len(lines) + 2) + pad * 2)
    text = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(text)
    y = pad
    for (t, f, track, col), lw, lh in zip(lines, widths, heights):
        x = (w - lw) / 2
        for ch in t:
            d.text((x, y), ch, font=f, fill=col + (255,))
            x += f.getlength(ch) + track * f.size
        if f is f_title:                            # ── YOU WERE KILLED BY ──
            cy = y + lh * 0.55
            lx0, lx1 = (w - lw) / 2 - gap * 2 - rule, (w - lw) / 2 - gap * 2
            rx0, rx1 = (w + lw) / 2 + gap * 2, (w + lw) / 2 + gap * 2 + rule
            d.line((lx0, cy, lx1, cy), fill=accent + (200,), width=max(1, int(1.5 * scale)))
            d.line((rx0, cy, rx1, cy), fill=accent + (200,), width=max(1, int(1.5 * scale)))
        y += lh + gap * (1.8 if f is f_title else 1.4)
    a = text.getchannel("A")
    glow = Image.new("RGBA", (w, h), glow_rgb + (0,))
    glow.putalpha(a.filter(ImageFilter.GaussianBlur(9 * scale)).point(lambda v: int(v * 0.9)))
    shade = Image.new("RGBA", (w, h), (10, 0, 0, 0))
    shade.putalpha(a.filter(ImageFilter.GaussianBlur(4 * scale)).point(lambda v: int(v * 0.6)))
    out = Image.alpha_composite(Image.alpha_composite(shade, glow), text)
    r, g, b, al = out.split()
    return Image.merge("RGBA", (ImageChops.multiply(r, al), ImageChops.multiply(g, al), ImageChops.multiply(b, al), al))


def short_parts(info, style, item="name"):
    """[(text, role)] for the one-line looks; role is "name", "plain" or "dim".
      Simple     NAME killed you              / NAME destroyed your CUTLASS BLACK
      Kill feed  NAME  KILLED  YOU            / NAME  DESTROYED  YOUR CUTLASS BLACK"""
    killer = str(info.get("killer") or "").strip()
    ship = str(info.get("item") or "").strip()[:28]
    if killer:
        killer = killer if len(killer) <= 28 else killer[:27] + "…"
        if style == "feed":
            return [(killer, "name"), ("destroyed" if ship else "killed", "dim"), (f"your {ship}" if ship else "You", "plain")]
        return [(killer, "name"), (f" destroyed your {ship}" if ship else " killed you", "plain")]
    title, name = str(info.get("title") or "You died"), str(info.get("name") or "").strip()
    if style == "feed" and name:
        return [(title, "plain"), (name[:28], "dim")]
    return [(title, "plain")]


def _render_short(info, font_dir, scale, main, accent, glow_rgb, style, item="name"):
    """One line: "NAME killed you", or a game-style kill-feed strip "NAME [weapon] YOU" on a dark bar."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

    def font(weight, size):
        try:
            return ImageFont.truetype(str(os.path.join(font_dir, f"Orbitron-{weight}.ttf")), max(8, int(size * scale)))
        except OSError:
            return ImageFont.load_default()

    feed = style == "feed"
    f_name, f_plain, f_dim = (font(700, 20), font(500, 18), font(500, 15)) if feed else (font(700, 30), font(500, 26), font(500, 20))
    raw = short_parts(info, style, item)
    parts = [(t if r == "icon" else t.upper(), {"name": f_name, "plain": f_plain, "dim": f_dim, "icon": f_dim}[r],
              {"name": main, "plain": (235, 235, 235), "dim": accent, "icon": accent}[r], r) for t, r in raw]
    sep = int((14 if feed else 0) * scale)
    pad_x, pad_y = int((16 if feed else 24) * scale), int((9 if feed else 18) * scale)
    lh = max(f.getbbox("HG09")[3] for _, f, _, r in parts if r != "icon")
    widths = [lh * 1.5 if r == "icon" else f.getlength(t) for t, f, _, r in parts]
    w = int(sum(widths) + sep * (len(parts) - 1) + pad_x * 2)
    h = int(lh + pad_y * 2)
    text = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(text)
    x = pad_x
    for (t, f, col, role), tw in zip(parts, widths):
        if role == "icon":
            _icon(d, t, x + tw / 2, pad_y + lh / 2, lh * 0.42, col + (255,), scale)
        else:
            top = pad_y + (lh - f.getbbox("HG09")[3]) * 0.6
            d.text((x, top), t, font=f, fill=col + (255,))
        x += tw + sep
    if feed:                                        # dark strip with a coloured edge, like the in-game feed
        bar = Image.new("RGBA", (w, h), (8, 10, 14, 190))
        ImageDraw.Draw(bar).rectangle((0, 0, max(2, int(3 * scale)) - 1, h), fill=glow_rgb + (255,))
        out = Image.alpha_composite(bar, text)
    else:
        a = text.getchannel("A")
        glow = Image.new("RGBA", (w, h), glow_rgb + (0,))
        glow.putalpha(a.filter(ImageFilter.GaussianBlur(7 * scale)).point(lambda v: int(v * 0.8)))
        shade = Image.new("RGBA", (w, h), (10, 0, 0, 0))
        shade.putalpha(a.filter(ImageFilter.GaussianBlur(3 * scale)).point(lambda v: int(v * 0.7)))
        out = Image.alpha_composite(Image.alpha_composite(shade, glow), text)
    r, g, b, al = out.split()
    return Image.merge("RGBA", (ImageChops.multiply(r, al), ImageChops.multiply(g, al), ImageChops.multiply(b, al), al))


def _render_panel(info, font_dir, scale, main, accent, style, item="name"):
    # (main here is the colour's strong shade: the tag, the edges and the icon tile)
    """Two game-style looks on a dark panel:
      banner  a wide bar: a solid coloured tag (KILLED BY / YOU DIED), the name, and what with (or its icon)
      card    a small kill-cam card for a corner: a skull tile, the headline, the name, and what with"""
    from PIL import Image, ImageDraw, ImageFont, ImageChops

    def font(weight, size):
        try:
            return ImageFont.truetype(str(os.path.join(font_dir, f"Orbitron-{weight}.ttf")), max(8, int(size * scale)))
        except OSError:
            return ImageFont.load_default()

    killer = str(info.get("killer") or "").strip()
    name = killer or str(info.get("name") or "").strip()
    name = name if len(name) <= 26 else name[:25] + "…"
    head = ("Killed by" if killer else str(info.get("title") or "You died")).upper()
    what = str(info.get("sub") or "").replace("_", " ").strip().upper()[:48]
    kind = "ship" if info.get("kind") == "ship" else ("weapon" if killer else None)
    item = "name"                                   # (no item icons yet)
    white, dark = (240, 240, 240), (14, 16, 20)
    if style == "banner":
        f_tag, f_name, f_what = font(700, 17), font(700, 28), font(500, 14)
        pad = int(12 * scale)
        th = f_name.getbbox("HG09")[3]
        tag_w = f_tag.getlength(head) + pad * 2
        icon_w = th * 1.2 if (item == "icon" and what and killer) else 0
        what_w = 0 if (item == "icon" and killer) else (f_what.getlength(what) if what else 0)
        w = int(tag_w + pad * 1.5 + f_name.getlength(name.upper()) + (pad * 1.5 + max(what_w, icon_w) if (what or icon_w) else 0) + pad * 1.5)
        h = int(th + pad * 2)
        out = Image.new("RGBA", (w, h), dark + (205,))
        d = ImageDraw.Draw(out)
        d.rectangle((0, 0, int(tag_w), h), fill=main + (255,))
        d.text((pad, (h - f_tag.getbbox("HG09")[3]) / 2), head, font=f_tag, fill=(255, 255, 255, 255))
        x = tag_w + pad * 1.5
        d.text((x, pad), name.upper(), font=f_name, fill=white + (255,))
        x += f_name.getlength(name.upper()) + pad * 1.5
        if icon_w:
            _icon(d, kind, x + icon_w / 2, h / 2, th * 0.4, accent + (255,), scale)
        elif what:
            d.text((x, (h - f_what.getbbox("HG09")[3]) / 2), what, font=f_what, fill=accent + (255,))
        d.rectangle((0, h - max(1, int(2 * scale)), w, h), fill=main + (255,))
    else:                                           # card
        f_head, f_name, f_what = font(500, 13), font(700, 24), font(500, 13)
        pad = int(14 * scale)
        tile = int(64 * scale)
        lines_w = max(f_head.getlength(head), f_name.getlength(name.upper()), f_what.getlength(what) if what else 0)
        w = int(pad + tile + pad + lines_w + pad * 1.5)
        hh = [f_head.getbbox("HG09")[3], f_name.getbbox("HG09")[3]] + ([f_what.getbbox("HG09")[3]] if what else [])
        h = int(max(tile, sum(hh) + pad * 0.6 * (len(hh) - 1)) + pad * 2)
        out = Image.new("RGBA", (w, h), dark + (215,))
        d = ImageDraw.Draw(out)
        d.rectangle((0, 0, max(2, int(3 * scale)) - 1, h), fill=main + (255,))
        ty = (h - tile) / 2
        d.rectangle((pad, ty, pad + tile, ty + tile), fill=main + (60,), outline=main + (255,), width=max(1, int(2 * scale)))
        _skull(out, pad + tile / 2, ty + tile / 2, tile * 0.62, white + (255,))
        x, y = pad * 2 + tile, (h - (sum(hh) + pad * 0.6 * (len(hh) - 1))) / 2
        d.text((x, y), head, font=f_head, fill=accent + (255,))
        y += hh[0] + pad * 0.6
        d.text((x, y), name.upper(), font=f_name, fill=white + (255,))
        y += hh[1] + pad * 0.6
        if what:
            d.text((x, y), what, font=f_what, fill=accent + (255,))
    r, g, b, al = out.split()
    return Image.merge("RGBA", (ImageChops.multiply(r, al), ImageChops.multiply(g, al), ImageChops.multiply(b, al), al))


class KillNotice(city_clock.CityClock):
    """The death notice's own window (its own class name, so it and the clock can be up at once)."""
    WCLASS, WTITLE, THREAD = "QuantumKillNotice", "Quantum death notice", "kill-notice"

    def __init__(self, font_dir):
        super().__init__(font_dir)
        self.position, self.look, self.xy = "upper", {"color": "red", "style": "full", "opacity": 100, "detail": "auto", "item": "name"}, (0.5, 0.2)

    def _set_look(self, look):
        self.look = {"color": look.get("color") if look.get("color") in COLORS else "red",
                     "style": look.get("style") if look.get("style") in STYLES else "full",
                     "opacity": look.get("opacity") if look.get("opacity") in OPACITIES else 100,
                     "detail": look.get("detail") if look.get("detail") in DETAILS else "auto",
                     "item": look.get("item") if look.get("item") in ITEMS else "name"}

    def _key(self, want, scale, h24, look):
        return (want.get("title"), want.get("name"), want.get("sub"), want.get("killer"), want.get("weapon"), want.get("extra"),
                round(scale, 2), look["color"], look["style"], look.get("detail"), look.get("item"))

    def _render(self, want, scale, h24, look):
        return render(want, self.font_dir, scale, look["color"], look["style"], look.get("detail", "auto"), look.get("item", "name"))
