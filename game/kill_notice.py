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
STYLES = ("full", "compact", "line", "feed")    # headline + name + detail / headline + name / "Name killed you" / kill-feed strip
OPACITIES = city_clock.OPACITIES


def death_text(cause):
    """{title, name, sub} for what the log says killed you (gamelog.death_cause), or a plain "You died"."""
    c = cause or {}
    by, how = c.get("by"), c.get("how")
    if by:
        detail = [c.get("weapon"), c.get("damage")] if how == "killed" else [c.get("ship"), c.get("reason_text") or c.get("reason")]
        return {"title": "You were killed by", "name": by, "sub": "  //  ".join(str(x) for x in detail if x),
                "killer": by, "weapon": c.get("weapon") if how == "killed" else c.get("ship")}
    if how == "ship destroyed":
        return {"title": "Ship destroyed", "name": c.get("ship") or "Your ship", "sub": c.get("reason_text") or c.get("reason") or ""}
    return {"title": "You died", "name": (c.get("damage") or "").replace("_", " ") or "", "sub": c.get("weapon") or ""}


def render(info, font_dir, scale=1.0, color="red", style="full"):
    """The notice picture (premultiplied-alpha RGBA, Pillow Image) for {"title", "name", "sub"}."""
    main, accent, glow_rgb = COLORS.get(color) or COLORS["red"]
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
    if style in ("line", "feed"):
        return _render_short(info, font_dir, scale, main, accent, glow_rgb, style)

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


def short_parts(info, style):
    """[(text, role)] for the one-line looks; role is "name", "plain" or "dim"."""
    killer = str(info.get("killer") or "").strip()
    if killer:
        killer = killer if len(killer) <= 28 else killer[:27] + "…"
        if style == "feed":
            weapon = str(info.get("weapon") or "").replace("_", " ").strip()[:28]
            return [(killer, "name")] + ([(f"[{weapon}]", "dim")] if weapon else [(">", "dim")]) + [("You", "plain")]
        return [(killer, "name"), (" killed you", "plain")]
    title, name = str(info.get("title") or "You died"), str(info.get("name") or "").strip()
    if style == "feed" and name:
        return [(title, "plain"), (f"[{name[:28]}]", "dim")]
    return [(title, "plain")]


def _render_short(info, font_dir, scale, main, accent, glow_rgb, style):
    """One line: "NAME killed you", or a game-style kill-feed strip "NAME [weapon] YOU" on a dark bar."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

    def font(weight, size):
        try:
            return ImageFont.truetype(str(os.path.join(font_dir, f"Orbitron-{weight}.ttf")), max(8, int(size * scale)))
        except OSError:
            return ImageFont.load_default()

    feed = style == "feed"
    f_name, f_plain, f_dim = (font(700, 20), font(500, 18), font(500, 15)) if feed else (font(700, 30), font(500, 26), font(500, 20))
    parts = [(t.upper(), {"name": f_name, "plain": f_plain, "dim": f_dim}[r],
              {"name": main, "plain": (235, 235, 235), "dim": accent}[r]) for t, r in short_parts(info, style)]
    sep = int((14 if feed else 0) * scale)
    pad_x, pad_y = int((16 if feed else 24) * scale), int((9 if feed else 18) * scale)
    widths = [f.getlength(t) for t, f, _ in parts]
    lh = max(f.getbbox("HG09")[3] for _, f, _ in parts)
    w = int(sum(widths) + sep * (len(parts) - 1) + pad_x * 2)
    h = int(lh + pad_y * 2)
    text = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(text)
    x = pad_x
    for (t, f, col), tw in zip(parts, widths):
        top = pad_y + (lh - f.getbbox("HG09")[3]) * 0.6
        d.text((x, top), t, font=f, fill=col + (255,))
        x += tw + sep
    if feed:                                        # dark strip with a coloured edge, like the in-game feed
        bar = Image.new("RGBA", (w, h), (8, 10, 14, 190))
        ImageDraw.Draw(bar).rectangle((0, 0, max(2, int(3 * scale)) - 1, h), fill=main + (255,))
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


class KillNotice(city_clock.CityClock):
    """The death notice's own window (its own class name, so it and the clock can be up at once)."""
    WCLASS, WTITLE, THREAD = "QuantumKillNotice", "Quantum death notice", "kill-notice"

    def __init__(self, font_dir):
        super().__init__(font_dir)
        self.position, self.look, self.xy = "upper", {"color": "red", "style": "full", "opacity": 100}, (0.5, 0.2)

    def _set_look(self, look):
        self.look = {"color": look.get("color") if look.get("color") in COLORS else "red",
                     "style": look.get("style") if look.get("style") in STYLES else "full",
                     "opacity": look.get("opacity") if look.get("opacity") in OPACITIES else 100}

    def _key(self, want, scale, h24, look):
        return (want.get("title"), want.get("name"), want.get("sub"), want.get("killer"), want.get("weapon"), round(scale, 2), look["color"], look["style"])

    def _render(self, want, scale, h24, look):
        return render(want, self.font_dir, scale, look["color"], look["style"])
