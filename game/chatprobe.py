"""Is Star Citizen's chat box open? Looked at on screen, so Quantum types /showlocation only into an open chat box.

The game doesn't log chat opening or closing, and telemetry can't see it, so Quantum used to follow it from your
Enter / Esc / chat-hide presses (and could get out of step), then check the letters it typed against your ship's
switches (slow). This looks at the picture instead:

    Learn (once, Settings > Hotkeys): Quantum brings the game to the front, takes pictures with chat closed, presses
    Enter, takes pictures with it open, presses Esc, and takes more with it closed again. The part of the screen that
    changed is the chat box; its look when open (edges, so the scene behind a see-through box matters little) is kept.

    Sending: a picture of that part before Enter (chat already open, say from typing to someone: don't type) and after
    it (the box came up: type /showlocation all at once; it didn't: chat is hidden or something's in the way, type
    nothing). Each look is a small grab of one strip of the screen, a few milliseconds.

Needs the game borderless or windowed (in exclusive fullscreen Windows hands back black pictures). Learn again after
moving chat or changing the resolution or UI scale.
"""
import base64
import time

try:
    from PIL import Image, ImageChops, ImageFilter, ImageOps
except Exception:                                     # Pillow is in requirements.txt; without it the probe is off
    Image = None

GRID_W = 320                 # whole-window pictures are shrunk to this width to find the box
TPL_W = 240                  # the box's picture is kept this wide (height to scale)
MIN_GAP = 0.12               # open and closed must score at least this far apart or the box can't be told reliably


class ProbeError(Exception):
    pass


# ------------------------------------------------------------------------------------------------ picture maths
def gray(img):
    return img.convert("L")


def edges(img):
    """Edge strength: borders, text and the cursor of the box, not the colour of what's behind it."""
    return gray(img).filter(ImageFilter.FIND_EDGES)


def ncc(a, b):
    """Normalised correlation of two same-size grey pictures: 1 alike, 0 unrelated."""
    pa, pb = list(a.getdata()), list(b.getdata())
    n = len(pa)
    if not n or n != len(pb):
        return 0.0
    ma, mb = sum(pa) / n, sum(pb) / n
    sab = saa = sbb = 0.0
    for x, y in zip(pa, pb):
        dx, dy = x - ma, y - mb
        sab += dx * dy
        saa += dx * dx
        sbb += dy * dy
    if saa <= 1e-9 or sbb <= 1e-9:
        return 0.0
    return sab / (saa * sbb) ** 0.5


def _mean(imgs):
    out = imgs[0]
    for k, im in enumerate(imgs[1:], start=2):
        out = Image.blend(out, im, 1.0 / k)
    return out


def _spread(imgs):
    """Per pixel, how much the pictures of one state differ from each other (the scene moving)."""
    out = Image.new("L", imgs[0].size, 0)
    for a in imgs:
        for b in imgs:
            if a is not b:
                out = ImageChops.lighter(out, ImageChops.difference(a, b))
    return out


def find_box(closed, opened, closed_again, thresh=14):
    """The rectangle (fractions of the window: x0, y0, x1, y1) that changed when chat opened and changed back when it
    closed. Inputs: lists of grey pictures, all GRID_W wide. Raises ProbeError with a reason a person can act on."""
    c, o, c2 = _mean(closed), _mean(opened), _mean(closed_again)
    noise = ImageChops.lighter(ImageChops.lighter(_spread(closed), _spread(closed_again)), _spread(opened))
    w, h = c.size
    pc, po, pc2, pn = c.load(), o.load(), c2.load(), noise.load()
    on = [[False] * w for _ in range(h)]
    changed_open = changed_back = 0
    for y in range(h):
        for x in range(w):
            d1, d2, n = abs(po[x, y] - pc[x, y]), abs(po[x, y] - pc2[x, y]), pn[x, y]
            if d1 > thresh + n and d2 > thresh + n:
                on[y][x] = True
                changed_open += 1
            elif d1 > thresh + n and d2 <= thresh / 2:
                changed_back += 1             # Enter changed it, Esc didn't: Enter closed a chat box that was open
    # Thin outlines of change are the scene or cockpit shifting a pixel or two (head movement, vibration); the chat box
    # is a solid patch. Opening (shrink, then grow back) keeps solid patches and drops the lines.
    m = Image.new("L", (w, h), 0)
    mp = m.load()
    for y in range(h):
        for x in range(w):
            if on[y][x]:
                mp[x, y] = 255
    m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5))
    mp = m.load()
    on = [[mp[x, y] > 0 for x in range(w)] for y in range(h)]
    changed_open = sum(map(sum, on))
    if changed_open < 20:
        if changed_back >= 20:
            raise ProbeError("The screen changed when Enter was pressed but not back when Esc was: chat was probably already "
                             "open when learning started. Close chat in game and learn again")
        raise ProbeError("Nothing appeared when Enter was pressed. Is chat hidden (F12 by default)? Show it, close it, "
                         "and learn again")
    # patches of change; the biggest is the box. A see-through box over a busy scene can change in pieces, so the
    # patches beside the biggest on its rows are joined to it.
    patches, seen = [], [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if on[y][x] and not seen[y][x]:
                stack, cells = [(x, y)], []
                seen[y][x] = True
                while stack:
                    cx, cy = stack.pop()
                    cells.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1),
                                   (cx + 2, cy), (cx - 2, cy), (cx, cy + 2), (cx, cy - 2)):    # small gaps bridged
                        if 0 <= nx < w and 0 <= ny < h and on[ny][nx] and not seen[ny][nx]:
                            seen[ny][nx] = True
                            stack.append((nx, ny))
                patches.append(cells)
    best = max(patches, key=len)
    xs, ys = [p[0] for p in best], [p[1] for p in best]
    bx0, bx1, by0, by1 = min(xs), max(xs), min(ys), max(ys)
    grew = True
    while grew:
        grew = False
        for cells in patches:
            px, py = [p[0] for p in cells], [p[1] for p in cells]
            if len(cells) < 3 or (min(px) >= bx0 and max(px) <= bx1 and min(py) >= by0 and max(py) <= by1):
                continue
            rows = min(max(py), by1) - max(min(py), by0)
            gap = max(min(px) - bx1, bx0 - max(px), 0)
            if rows >= 0 and min(py) >= by0 - 2 and max(py) <= by1 + 2 and gap <= w // 12:
                bx0, bx1, by0, by1 = min(bx0, min(px)), max(bx1, max(px)), min(by0, min(py)), max(by1, max(py))
                grew = True
    x0, x1, y0, y1 = max(0, bx0 - 1), min(w, bx1 + 2), max(0, by0 - 1), min(h, by1 + 2)
    if len(best) < 20 or (x1 - x0) < 6 or (y1 - y0) < 2:
        raise ProbeError("Only small bits of the screen changed when chat opened. Hold still (no flying or mouse) "
                         "while it learns, and try again")
    if (x1 - x0) * (y1 - y0) > 0.5 * w * h:
        raise ProbeError("Most of the screen changed while learning. Hold still (stop the ship, don't move the mouse) "
                         "and try again")
    return x0 / w, y0 / h, x1 / w, y1 / h


def crop(img, box, width=None):
    """The box's part of a full-size picture, shrunk to `width` (TPL_W) wide."""
    w, h = img.size
    x0, y0 = int(box[0] * w), int(box[1] * h)
    x1, y1 = max(int(box[2] * w), x0 + 1), max(int(box[3] * h), y0 + 1)
    part = img.crop((x0, y0, x1, y1))
    tw = min(width or TPL_W, part.size[0])
    th = max(4, round(part.size[1] * tw / part.size[0]))
    return part.resize((tw, th), Image.BILINEAR)


MIN_LINES = 300              # a real chat window has well over this many lines of its own (at TPL_W wide)
EDGE_ON = 40                 # edge strength that counts as a line
SHIFT_PX = 3                 # lines may sit this many template pixels off (the cockpit sways)
SHIFT_STEP = 2               # tried at offsets this far apart, each line grown by 1 to cover the steps between


def _lines(img, grow=0):
    """Where the picture has lines (255) or not (0); grown by `grow` pixels each way when asked."""
    e = edges(img).point(lambda v: 255 if v >= EDGE_ON else 0)
    return e.filter(ImageFilter.MaxFilter(2 * grow + 1)) if grow else e


DIM_TOP = 110                # a picture whose bright end (98th percentile) is under this is darkened, not plain dark


def lift_dim(img):
    """A darkened picture stretched back to full contrast. Downed, the game dims the screen and fades it in and out:
    the chat window's frame is still there, only too faint for EDGE_ON, so it read as closed and the death
    /showlocation was never typed. Pictures at normal brightness are left alone. The stretch brings up noise too, but
    _match takes off what chance would find, and is_open still needs the window and its buttons both."""
    g = gray(img)
    hist = g.histogram()
    n, acc, top = sum(hist) or 1, 0, 0
    for v in range(255, -1, -1):
        acc += hist[v]
        if acc >= 0.02 * n:
            top = v
            break
    if top >= DIM_TOP or top < 6:               # normal brightness, or black (nothing to bring back)
        return g
    return ImageOps.autocontrast(g, cutoff=1)


def _count(img):
    return img.histogram()[255]


class ChatBox:
    """What was learned: where the box is, and the lines that are there only while chat is open (its frame, the header
    bar, the input field, the buttons). The chat history shows with chat closed too, and its text changes, so it's left
    out. Score: the share of those lines found in a picture. Open ~1, closed near 0."""

    BTN = (0.70, 0.0, 1.0, 0.28)   # the chat window's top-right corner: its pin and X buttons (fractions of the box)

    def __init__(self, box, mask, threshold, scores=None, learned_at=None, window=None, btn_threshold=None):
        self.box, self.mask, self.threshold = tuple(box), mask, threshold
        self.btn_threshold = btn_threshold         # None: the corner has too few lines to check on its own
        self.template = mask                        # (its size is what grab_box shrinks to)
        self.scores = scores or {}
        self.learned_at = learned_at or time.time()
        self.window = window                        # (w, h) of the game when learned: a different size, learn again
        w, h = mask.size
        b = self.BTN
        self._btn = (int(b[0] * w), int(b[1] * h), int(b[2] * w), int(b[3] * h))
        self._n = max(1, _count(mask))
        self._n_btn = _count(mask.crop(self._btn))

    @staticmethod
    def _match(ln, mask, n):
        """The share of the mask's lines found in `ln` at the best small offset, less the share of `ln` that's lines
        anyway (what chance would find)."""
        if n <= 0:
            return 0.0
        density = _count(ln) / (ln.size[0] * ln.size[1])
        best = 0
        r = range(-SHIFT_PX + 1, SHIFT_PX, SHIFT_STEP) if SHIFT_PX > 1 else (0,)
        for dx in r:
            for dy in r:
                best = max(best, _count(ImageChops.multiply(ImageChops.offset(ln, dx, dy), mask)))
        return best / n - density

    def scores_of(self, full_or_part, is_part=False):
        """(whole chat window, its buttons): how much better than chance their lines are found. A busy scene has lines
        everywhere, so it finds many by chance and as many are taken off again: it scores about 0. Open: well above."""
        part = full_or_part if is_part else crop(full_or_part, self.box)
        if part.size != self.mask.size:
            part = part.resize(self.mask.size, Image.BILINEAR)
        ln = _lines(lift_dim(part), 1)
        whole = self._match(ln, self.mask, self._n)
        btn = self._match(ln.crop(self._btn), self.mask.crop(self._btn), self._n_btn)
        return whole, btn

    def score(self, full_or_part, is_part=False):
        return self.scores_of(full_or_part, is_part)[0]

    def is_open(self, img, is_part=False):
        """Open only when both the chat window and its X / pin buttons are seen: typing into a closed chat would
        land on key bindings, so a doubtful look counts as closed."""
        whole, btn = self.scores_of(img, is_part)
        return whole >= self.threshold and (self.btn_threshold is None or btn >= self.btn_threshold)

    # ---- kept in Quantum's settings
    def to_dict(self):
        return {"v": 2, "box": list(self.box), "w": self.mask.size[0], "h": self.mask.size[1],
                "mask": base64.b64encode(self.mask.tobytes()).decode(), "threshold": self.threshold,
                "btn_threshold": self.btn_threshold,
                "scores": self.scores, "learned_at": self.learned_at, "window": list(self.window or [])}

    @classmethod
    def from_dict(cls, d):
        if not d or Image is None or d.get("v") != 2:   # learned by the first version: learn again
            return None
        try:
            mask = Image.frombytes("L", (int(d["w"]), int(d["h"])), base64.b64decode(d["mask"]))
            return cls(d["box"], mask, float(d["threshold"]), d.get("scores"), d.get("learned_at"),
                       tuple(d.get("window") or ()) or None, d.get("btn_threshold"))
        except Exception:
            return None


def learn(closed, opened, closed_again):
    """Full-size pictures (Pillow, any mode) of the game with chat closed, open, and closed again -> ChatBox."""
    if Image is None:
        raise ProbeError("Pillow isn't installed")
    small = lambda ims: [gray(im).resize((GRID_W, max(1, round(im.size[1] * GRID_W / im.size[0]))), Image.BILINEAR)
                         for im in ims]
    box = find_box(small(closed), small(opened), small(closed_again))
    # lines in every open picture...
    there = None
    for im in opened:
        ln = _lines(crop(im, box))
        there = ln if there is None else ImageChops.darker(there, ln)
    # ...and nowhere near a line in any closed one
    gone = None
    for im in closed + closed_again:
        ln = _lines(crop(im, box), SHIFT_PX)
        gone = ln if gone is None else ImageChops.lighter(gone, ln)
    mask = ImageChops.subtract(there, gone)
    # The open chat window adds a frame, a header, buttons and an input field to what's there closed: clearly more
    # lines. Fewer means the two were the other way round (chat was open when "closed" was pictured): learning that
    # would read a closed chat as open, the one mistake that types into key bindings.
    n_open = min(_count(_lines(crop(im, box))) for im in opened)
    n_closed = max(_count(_lines(crop(im, box))) for im in closed + closed_again)
    if n_open < 1.2 * n_closed or _count(mask) < MIN_LINES:
        raise ProbeError("Open and closed looked the wrong way round (chat was probably open to start with)")
    if _count(mask) < 40:
        raise ProbeError("The chat box shows too few lines of its own to pick out. Learn again where the view behind "
                         "chat is plainer (sky, a wall), holding still")
    probe = ChatBox(box, mask, 0.5, window=opened[0].size)
    s_open = [probe.scores_of(im) for im in opened]
    s_closed = [probe.scores_of(im) for im in closed + closed_again]
    lo, hi = min(x[0] for x in s_open), max(x[0] for x in s_closed)
    if lo - hi < MIN_GAP:
        raise ProbeError(f"The chat box doesn't stand out enough from the scene behind it (open {lo:.2f}, closed "
                         f"{hi:.2f}). Try somewhere with a plainer background, holding still, and learn again")
    # Closed scores sit near 0 over any scene (about 0.1 over a busy one); open well above. The cut sits low in the
    # gap, at most 0.2, but safely above what closed scored here.
    probe.threshold = round(max(hi + 0.12, min(0.2, lo - 0.2)), 3)
    probe.scores = {"open_min": round(lo, 3), "closed_max": round(hi, 3), "lines": _count(mask)}
    if probe._n_btn >= 15:                         # the X and pin buttons: a second, independent look
        blo, bhi = min(x[1] for x in s_open), max(x[1] for x in s_closed)
        if blo - bhi >= MIN_GAP:
            probe.btn_threshold = round(max(bhi + 0.12, min(0.3, blo - 0.2)), 3)
            probe.scores.update(btn_open_min=round(blo, 3), btn_closed_max=round(bhi, 3))
    return probe


# ------------------------------------------------------------------------------------------------ Windows glue
def _to_image(shot):
    return Image.frombuffer("RGBA", (shot.w, shot.h), shot.bgra, "raw", "BGRA", 0, 1)


def window_rect(hwnd):
    """The game's client area in real screen pixels (x, y, w, h)."""
    from sources import datarunner as dr
    return dr._dpi(lambda: dr._client(hwnd))


def grab_window(hwnd):
    from sources import datarunner as dr
    x, y, w, h = window_rect(hwnd)
    return _to_image(dr._dpi(lambda: dr._grab(x, y, w, h)))


def grab_box(hwnd, probe):
    """Just the chat box's strip of the screen, shrunk to the template size."""
    from sources import datarunner as dr
    x, y, w, h = window_rect(hwnd)
    b = probe.box
    bx, by = x + int(b[0] * w), y + int(b[1] * h)
    bw, bh = max(1, int((b[2] - b[0]) * w)), max(1, int((b[3] - b[1]) * h))
    part = _to_image(dr._dpi(lambda: dr._grab(bx, by, bw, bh)))
    tw, th = probe.template.size
    return part.resize((tw, th), Image.BILINEAR), (w, h)


def looks_black(img):
    """Exclusive fullscreen hands back an all-black picture."""
    return max(gray(img).resize((32, 18)).getdata()) < 8
