"""Types /showlocation into Star Citizen for you: on a global hotkey (default F10) and/or on a timer.

Windows only, pure ctypes (no extra packages). Keystrokes are only sent when Star Citizen is the
foreground window, and they're sent as keyboard scan codes because the game reads raw keyboard input.
The game then copies your coordinates to the clipboard, where watcher.py picks them up as usual.

Sequence: [open chat key] -> "/showlocation" -> Enter.
Note: the hotkey is read from the key's state, so the game also still sees that key press.

Hidden chat: the game's chat show/hide key (F12 by default) hides the chat window, and then Enter no
longer opens a chat box: "/showlocation" would land on your key bindings instead (s, h, o, w...). The
game doesn't log when chat is shown or hidden, so Quantum watches that key itself while the game is
focused and won't type while it thinks chat is hidden. If it gets out of step (you hid chat before
Quantum started, say), press the /showlocation key twice within a few seconds to send anyway; that
also tells Quantum chat is showing.

Typing safely: /showlocation is never typed with Caps Lock on (it would read /SHOWLOCATION). Automatic sends
(after a quantum jump, entering an atmosphere, a picked-up cargo) are queued and typed only once the game is
focused, no key or button is being pressed for a moment (keyboard, mouse buttons, sticks, gamepads; moving the mouse
or a stick doesn't count),
chat isn't open or hidden, and, for up to 45 s, the camera isn't in third-person. The chat box and the camera
aren't in Game.log either, so they're followed the same way as hidden chat: Enter presses in game open and close
chat (Esc closes it), presses of the camera key (F4) flip first/third-person. Pressing the /showlocation key
twice sends anyway and resets what Quantum thinks.
"""
import os
import random
import re
import threading
import time

AVAILABLE = os.name == "nt"
COMMAND = "/showlocation"
FKEYS = {f"F{i}": 0x6F + i for i in range(1, 13)}          # F1 = 0x70 ... F12 = 0x7B
SC_ENTER, SC_LSHIFT = 0x1C, 0x2A

if AVAILABLE:
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    INPUT_KEYBOARD, KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE = 1, 0x0002, 0x0008
    WM_HOTKEY, WM_QUIT, MOD_NOREPEAT = 0x0312, 0x0012, 0x4000

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                    ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]

    class MOUSEINPUT(ctypes.Structure):
        _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                    ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]

    class HARDWAREINPUT(ctypes.Structure):
        _fields_ = [("uMsg", wintypes.DWORD), ("wParamL", wintypes.WORD), ("wParamH", wintypes.WORD)]

    class _INPUTUNION(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT), ("mi", MOUSEINPUT), ("hi", HARDWAREINPUT)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("u", _INPUTUNION)]

    user32.SendInput.argtypes = (wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
    user32.VkKeyScanW.argtypes = (wintypes.WCHAR,)
    user32.VkKeyScanW.restype = ctypes.c_short
    user32.MapVirtualKeyW.argtypes = (wintypes.UINT, wintypes.UINT)
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowTextW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
    user32.GetAsyncKeyState.argtypes = (ctypes.c_int,)
    user32.GetAsyncKeyState.restype = ctypes.c_short
    user32.PostThreadMessageW.argtypes = (wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    user32.FindWindowW.argtypes = (wintypes.LPCWSTR, wintypes.LPCWSTR)
    user32.FindWindowW.restype = wintypes.HWND
    user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
    user32.ShowWindow.argtypes = (wintypes.HWND, ctypes.c_int)

    _k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _k32.OpenProcess.restype = wintypes.HANDLE
    _k32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    _k32.QueryFullProcessImageNameW.argtypes = (wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR,
                                                ctypes.POINTER(wintypes.DWORD))
    _k32.CloseHandle.argtypes = (wintypes.HANDLE,)
    user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
    user32.IsWindowVisible.argtypes = (wintypes.HWND,)
    _WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = (_WNDENUMPROC, wintypes.LPARAM)

    def _window_exe(h):
        """The program file name (lower case) behind a window, or ""."""
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(h, ctypes.byref(pid))
        ph = _k32.OpenProcess(0x1000, False, pid.value)             # PROCESS_QUERY_LIMITED_INFORMATION
        if not ph:
            return ""
        try:
            buf, n = ctypes.create_unicode_buffer(1024), wintypes.DWORD(1024)
            return os.path.basename(buf.value).lower() if _k32.QueryFullProcessImageNameW(ph, 0, buf, ctypes.byref(n)) else ""
        finally:
            _k32.CloseHandle(ph)

    def _title(h):
        buf = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(h, buf, 256)
        return buf.value

    def find_game_window():
        """The game's main window. Found by its program (StarCitizen.exe), not its exact title: the title
        isn't exactly "Star Citizen" on every build/PC, and an exact-title lookup (FindWindow) then found
        nothing, so anti-AFK sat waiting for a game window forever and never sent a thing."""
        found = []

        def each(h, _):
            if user32.IsWindowVisible(h):
                exe = _window_exe(h)
                if exe == "starcitizen.exe" or (not exe and "star citizen" in _title(h).lower()):
                    found.append(h)
                    return False
            return True
        try:
            user32.EnumWindows(_WNDENUMPROC(each), 0)
        except Exception:
            pass
        return found[0] if found else user32.FindWindowW(None, "Star Citizen")

    def game_window_open():
        """Is there a Star Citizen window at all (focused or not)?"""
        return bool(find_game_window())

    VK_F13, SC_F13, SC_F1, VK_MENU = 0x7C, 0x64, 0x3B, 0x12
    MOUSEEVENTF_MOVE, INPUT_MOUSE = 0x0001, 0

    def _vk_tap(vk, scan, hold=0.04):
        """A key the game hasn't bound (F13): sent with both its virtual key and scan code."""
        for up in (False, True):
            inp = INPUT(type=INPUT_KEYBOARD)
            inp.u.ki = KEYBDINPUT(vk, scan, KEYEVENTF_KEYUP if up else 0, 0, 0)
            user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))
            time.sleep(hold)

    def _mouse_nudge():
        """Move the mouse one pixel and straight back: real input to the game, but nothing moves."""
        for dx in (1, -1):
            inp = INPUT(type=INPUT_MOUSE)
            inp.u.mi = MOUSEINPUT(dx, 0, 0, MOUSEEVENTF_MOVE, 0, 0)
            user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))
            time.sleep(0.05)

    def focus_game():
        """Bring Star Citizen to the front (Windows only lets a program do this right after a key press,
        so Alt is tapped first, the usual way around that)."""
        h = find_game_window()
        if not h:
            return False
        _vk_tap(VK_MENU, 0x38, 0.02)
        user32.ShowWindow(h, 9)                    # SW_RESTORE
        user32.SetForegroundWindow(h)
        time.sleep(0.4)
        return game_in_focus()

    def _scan(code, up=False):
        inp = INPUT(type=INPUT_KEYBOARD)
        inp.u.ki = KEYBDINPUT(0, code, KEYEVENTF_SCANCODE | (KEYEVENTF_KEYUP if up else 0), 0, 0)
        user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))

    def _tap(code, hold=0.03):
        _scan(code)
        time.sleep(hold)
        _scan(code, up=True)

    def _type(text, gap=0.025):
        for ch in text:
            vks = user32.VkKeyScanW(ch)
            if vks == -1:
                continue
            vk, shift = vks & 0xFF, (vks >> 8) & 1
            code = user32.MapVirtualKeyW(vk, 0)          # MAPVK_VK_TO_VSC: follows your keyboard layout
            if shift:
                _scan(SC_LSHIFT)
            _tap(code, 0.02)
            if shift:
                _scan(SC_LSHIFT, up=True)
            time.sleep(gap)

    def foreground_title():
        buf = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(user32.GetForegroundWindow(), buf, 256)
        return buf.value

    def game_in_focus():
        h = user32.GetForegroundWindow()
        if not h:
            return False
        # By program first: a browser tab titled "Star Citizen ..." isn't the game, and keys typed
        # there (/showlocation) would go into the web page.
        exe = _window_exe(h)
        return exe == "starcitizen.exe" or (not exe and "star citizen" in _title(h).lower())

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)

    class _LASTINPUTINFO(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]

    def idle_seconds():
        """How long since the last keyboard or mouse input anywhere (anti-AFK's own inputs count too)."""
        li = _LASTINPUTINFO(ctypes.sizeof(_LASTINPUTINFO), 0)
        if not user32.GetLastInputInfo(ctypes.byref(li)):
            return 1e9
        return ((kernel32.GetTickCount() - li.dwTime) & 0xFFFFFFFF) / 1000.0

    user32.GetKeyState.argtypes = (ctypes.c_int,)
    user32.GetKeyState.restype = ctypes.c_short
    VK_CAPITAL, VK_RETURN, VK_ESCAPE = 0x14, 0x0D, 0x1B

    def caps_lock_on():
        """Caps Lock's light. With it on, /showlocation is typed as /SHOWLOCATION and the game ignores it."""
        return bool(user32.GetKeyState(VK_CAPITAL) & 1)

    # Keys whose "held" bit isn't a press you're making (toggle locks, the IME's injected-character key)
    _NOT_HELD = {VK_CAPITAL, 0x90, 0x91, 0xE7, 0xFF}

    def any_key_held():
        """A keyboard key or mouse button held down right now (the physical state, game focused or not)."""
        for vk in range(0x01, 0xFF):
            if vk not in _NOT_HELD and user32.GetAsyncKeyState(vk) & 0x8000:
                return True
        return False

    # Joysticks, HOTAS, pedals and gamepads: GetLastInputInfo only sees the keyboard and mouse, so they're read
    # here. winmm (joyGetPosEx) sees any game controller Windows knows (up to 16, 6 axes, 32 buttons, a hat);
    # XInput covers Xbox pads too. Neither needs a package.
    class JOYINFOEX(ctypes.Structure):
        _fields_ = [("dwSize", wintypes.DWORD), ("dwFlags", wintypes.DWORD), ("dwXpos", wintypes.DWORD),
                    ("dwYpos", wintypes.DWORD), ("dwZpos", wintypes.DWORD), ("dwRpos", wintypes.DWORD),
                    ("dwUpos", wintypes.DWORD), ("dwVpos", wintypes.DWORD), ("dwButtons", wintypes.DWORD),
                    ("dwButtonNumber", wintypes.DWORD), ("dwPOV", wintypes.DWORD),
                    ("dwReserved1", wintypes.DWORD), ("dwReserved2", wintypes.DWORD)]

    class XINPUT_GAMEPAD(ctypes.Structure):
        _fields_ = [("wButtons", wintypes.WORD), ("bLeftTrigger", ctypes.c_ubyte), ("bRightTrigger", ctypes.c_ubyte),
                    ("sThumbLX", ctypes.c_short), ("sThumbLY", ctypes.c_short),
                    ("sThumbRX", ctypes.c_short), ("sThumbRY", ctypes.c_short)]

    class XINPUT_STATE(ctypes.Structure):
        _fields_ = [("dwPacketNumber", wintypes.DWORD), ("Gamepad", XINPUT_GAMEPAD)]

    try:
        _winmm = ctypes.WinDLL("winmm")
        _winmm.joyGetPosEx.argtypes = (wintypes.UINT, ctypes.POINTER(JOYINFOEX))
        _winmm.joyGetPosEx.restype = wintypes.UINT
    except Exception:
        _winmm = None
    _xinput = None
    for _dll in ("xinput1_4", "xinput1_3", "xinput9_1_0"):
        try:
            _xinput = ctypes.WinDLL(_dll)
            _xinput.XInputGetState.argtypes = (wintypes.DWORD, ctypes.POINTER(XINPUT_STATE))
            _xinput.XInputGetState.restype = wintypes.DWORD
            break
        except Exception:
            _xinput = None

    def _joy_read(i):
        """(axes tuple, buttons, pov) of controller i, or None when nothing's plugged in there."""
        if not _winmm:
            return None
        ji = JOYINFOEX()
        ji.dwSize, ji.dwFlags = ctypes.sizeof(JOYINFOEX), 0xFF          # JOY_RETURNALL
        if _winmm.joyGetPosEx(i, ctypes.byref(ji)) != 0:
            return None
        return ((ji.dwXpos, ji.dwYpos, ji.dwZpos, ji.dwRpos, ji.dwUpos, ji.dwVpos), ji.dwButtons, ji.dwPOV)

    def _xinput_active(i):
        if not _xinput:
            return None
        st = XINPUT_STATE()
        if _xinput.XInputGetState(i, ctypes.byref(st)) != 0:
            return None
        g, dz = st.Gamepad, 7849                                        # the documented left-stick dead zone
        return bool(g.wButtons or g.bLeftTrigger > 30 or g.bRightTrigger > 30 or
                    max(abs(g.sThumbLX), abs(g.sThumbLY), abs(g.sThumbRX), abs(g.sThumbRY)) > dz)

    def _xinput_buttons(i):
        """An Xbox pad's buttons (XInput bit mask), or None when nothing's plugged in there."""
        if not _xinput:
            return None
        st = XINPUT_STATE()
        if _xinput.XInputGetState(i, ctypes.byref(st)) != 0:
            return None
        return st.Gamepad.wButtons

    def we_are_admin():
        try:
            return bool(ctypes.windll.shell32.IsUserAnAdmin())
        except Exception:
            return False

    def foreground_elevated():
        """True if the focused window's process runs as administrator (or we can't even look at it,
        which in practice means it's elevated and we aren't)."""
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), ctypes.byref(pid))
        h = kernel32.OpenProcess(0x1000, False, pid.value)          # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return True
        try:
            tok = wintypes.HANDLE()
            if not advapi32.OpenProcessToken(h, 0x0008, ctypes.byref(tok)):   # TOKEN_QUERY
                return True
            try:
                elev, size = wintypes.DWORD(), wintypes.DWORD()
                if not advapi32.GetTokenInformation(tok, 20, ctypes.byref(elev), 4, ctypes.byref(size)):
                    return False                                     # 20 = TokenElevation
                return bool(elev.value)
            finally:
                kernel32.CloseHandle(tok)
        finally:
            kernel32.CloseHandle(h)
else:
    def game_in_focus():
        return False

    def focus_game():
        return False

    def game_window_open():
        return False

    def foreground_title():
        return ""

    def we_are_admin():
        return False

    def foreground_elevated():
        return False

    def idle_seconds():
        return 1e9

    def caps_lock_on():
        return False

    def any_key_held():
        return False

    def _joy_read(i):
        return None

    def _xinput_active(i):
        return None

    def _xinput_buttons(i):
        return None


# ---------------------------------------------------------------- the camera key on sticks and gamepads
# The game keeps the bindings you changed in LIVE\user\client\0\Profiles\default\actionmaps.xml (only the changes:
# F4 on the keyboard is the default, so it isn't listed). The camera actions there (cycle view, third-person) bound
# to a joystick button or hat, or a gamepad button, are watched like the keyboard's camera key.
CAM_ACTION = re.compile(r"(?i)view_cycle|third_?person|thirdperson|toggle_?cam|cam(era)?_?(toggle|cycle|mode|switch)|"
                        r"view_?(toggle|mode)|toggle_?view|switch_?view")
XINPUT_BITS = {"dpad_up": 0x0001, "dpad_down": 0x0002, "dpad_left": 0x0004, "dpad_right": 0x0008, "start": 0x0010,
               "back": 0x0020, "thumbl": 0x0040, "thumbr": 0x0080, "shoulderl": 0x0100, "shoulderr": 0x0200,
               "a": 0x1000, "b": 0x2000, "x": 0x4000, "y": 0x8000}
HAT_DIR = {"up": 0, "right": 9000, "down": 18000, "left": 27000}
# Which situation an action map is for: in a seat (ships, ground vehicles, turrets) or on foot. A stick button bound
# only in a ship's maps does nothing on foot, so a press of it then isn't counted.
SEAT_MAPS = re.compile(r"(?i)spaceship|vehicle|turret|mining|salvage|tractor|mfd|seat|lights_controller")
FOOT_MAPS = re.compile(r"(?i)^player|eva|on_?foot|character|prone|incapacitated|mobiglas")


def map_context(name):
    """'spaceship_view' -> "seat", 'player' -> "foot", anything else (general, camera, ui) -> "any"."""
    return "seat" if SEAT_MAPS.search(name or "") else "foot" if FOOT_MAPS.search(name or "") else "any"


def actionmaps_path(log_path):
    """actionmaps.xml next to the Game.log Quantum reads (its LIVE / PTU folder), or None."""
    if not log_path:
        return None
    base = os.path.dirname(str(log_path))
    for sub in (("user", "client", "0", "Profiles", "default"), ("USER", "Client", "0", "Profiles", "default")):
        f = os.path.join(base, *sub, "actionmaps.xml")
        if os.path.isfile(f):
            return f
    return None


def camera_bindings(path):
    """{"js": [(instance, ("button", n) | ("hat", n, angle), context)], "gp": [(xinput bit, context)],
    "joysticks": {instance: product},
    "actions": [names]} for the camera actions in an actionmaps.xml. Empty lists when there are none."""
    import xml.etree.ElementTree as ET
    out = {"js": [], "gp": [], "joysticks": {}, "actions": []}
    try:
        root = ET.parse(path).getroot()
    except Exception:
        return out
    for o in root.iter("options"):
        if (o.get("type") or "").lower() == "joystick" and o.get("instance"):
            out["joysticks"][int(o.get("instance"))] = (o.get("Product") or "").strip()
    for amap in root.iter("actionmap"):
      ctx = map_context(amap.get("name"))
      for a in amap.iter("action"):
        name = a.get("name") or ""
        if not CAM_ACTION.search(name):
            continue
        for rb in a.iter("rebind"):
            inp = (rb.get("input") or "").strip().lower()
            m = re.fullmatch(r"js(\d+)_button(\d+)", inp)
            h = re.fullmatch(r"js(\d+)_hat(\d+)_(up|down|left|right)", inp)
            g = re.fullmatch(r"gp\d+_([a-z_]+)", inp)
            if m:
                out["js"].append((int(m.group(1)), ("button", int(m.group(2))), ctx))
            elif h:
                out["js"].append((int(h.group(1)), ("hat", int(h.group(2)), HAT_DIR[h.group(3)]), ctx))
            elif g and g.group(1) in XINPUT_BITS:
                out["gp"].append((XINPUT_BITS[g.group(1)], ctx))
            else:
                continue
            if name not in out["actions"]:
                out["actions"].append(name)
    return out


class InputMonitor:
    """Watches, on its own thread, the things that decide whether it's safe to type into the game right now:
      - any input at all: keyboard and mouse (Windows' last-input time plus keys held down) and game controllers
        (sticks, throttles, pedals, gamepads: buttons, hats, and axes that moved);
      - whether the game's chat box is open: Enter presses the game saw (while it's focused) open and close it,
        Esc closes it;
      - whether you've switched to third-person: presses of the game's camera view key (F4 by default).
    The sender's own keystrokes are ignored (owner._injecting)."""
    AXIS_JITTER = 1500          # of 0..65535: a stick resting in place drifts less than this
    JOY_RESCAN_S = 10.0         # which controller slots are in use: looked up again this often

    def __init__(self, owner):
        self.o = owner
        self.last_active = 0.0  # time.time() of the last input seen from anything
        self.joy_last = 0.0     # ...from a game controller alone
        self._joys, self._joy_scan, self._joy_prev = [], 0.0, {}
        self._joy_btn, self._joy_pov, self._gp_btn = {}, {}, {}
        self.cam = {"js": [], "gp": [], "joysticks": {}, "actions": []}   # camera_bindings(): watched on sticks and pads
        self._cam_file, self._cam_mtime, self._cam_check = None, None, 0.0
        self._edge = {}
        self._kb_last = {}      # last counted Enter / Esc / ~ press (debounce)
        self._cam_down = {}     # camera buttons on sticks / pads held down now: since when (see _held_press)
        self._kcam_at = 0.0     # the keyboard camera key held down since (0: it's up)
        if AVAILABLE:
            threading.Thread(target=self._loop, daemon=True, name="input-monitor").start()

    _vkc = None

    def _vk_console(self):
        """The virtual key of the key left of 1 on this keyboard layout (looked up once)."""
        if self._vkc is None:
            try:
                self._vkc = user32.MapVirtualKeyW(0x29, 1) or 0xC0     # MAPVK_VSC_TO_VK; VK_OEM_3 ("~") failing that
            except Exception:
                self._vkc = 0xC0
        return self._vkc

    def quiet_for(self):
        """Seconds since a key or button was last pressed or held, on anything (keyboard, mouse buttons, stick and
        gamepad buttons and hats). Moving the mouse or a stick, or holding the throttle, doesn't count: none of it
        gets into the chat box. It used to, and flying on after a quantum jump never left a quiet moment, so the
        /showlocation for the jump's end waited until it was dropped."""
        return time.time() - self.last_active if self.last_active else 1e9

    def _debounced(self, key, hit, now):
        """A press of `key` only counts ENTER_DEBOUNCE_S after the last one that did."""
        if not hit:
            return False
        if now - self._kb_last.get(key, 0.0) < self.o.ENTER_DEBOUNCE_S:
            return False
        self._kb_last[key] = now
        return True

    def _pressed(self, vk, down):
        was = self._edge.get(vk, False)
        self._edge[vk] = down
        return down and not was

    def _loop(self):
        tick = 0
        while not self.o._stop.wait(0.02):
            tick += 1
            now = time.time()
            try:
                held = any_key_held()
                if held:
                    self.last_active = now
                injecting = self.o._injecting
                focused = game_in_focus() if tick % 5 == 0 or held else None
                # Enter / Esc / camera key: read every 20 ms so a quick tap isn't missed
                enter = bool(user32.GetAsyncKeyState(VK_RETURN) & 0x8000)
                esc = bool(user32.GetAsyncKeyState(VK_ESCAPE) & 0x8000)
                vk_cam = FKEYS.get(self.o.view_key) if self.o.view_key else None
                cam = bool(user32.GetAsyncKeyState(vk_cam) & 0x8000) if vk_cam else False
                # the developer console's key: the one left of 1 (scan code 0x29), "~" or "`" on US keyboards, "^", "²",
                # "ö"… elsewhere, so it's found by its place on the keyboard, not its letter
                vk_con = self._vk_console()
                con = bool(user32.GetAsyncKeyState(vk_con) & 0x8000) if vk_con else False
                pe, pc = self._pressed(VK_RETURN, enter), self._pressed(VK_ESCAPE, esc)
                # the camera key counts when it's let go after a tap; held longer it's looking around, not a view change
                pcam = False
                if cam and not self._kcam_at:
                    self._kcam_at = now
                elif not cam and self._kcam_at:
                    held, self._kcam_at = now - self._kcam_at, 0.0
                    if held <= self.o.cam_max_hold:
                        pcam = True
                    elif not injecting:
                        self.o._event(f"{self.o.view_key}: camera key held {int(held * 1000)} ms: not counted (a hold "
                                      f"looks around, it isn't a view change)")
                pcon = self._pressed(-2, con)
                # chatter on Enter / Esc / ~ (a key bouncing) is one press, not several
                pe, pc, pcon = (self._debounced(k, hit, now) for k, hit in (("enter", pe), ("esc", pc), ("con", pcon)))
                if (pe or pc or pcam or pcon) and not injecting:
                    if focused is None:
                        focused = game_in_focus()
                    if focused:
                        if (pe or pc) and not self.o.console_open:
                            self.o._chat_key_seen("enter" if pe else "esc")   # learning the chat window from your use
                        if pcon and not self.o.chat_open:     # (a "~" typed in a chat message isn't the console)
                            self.o._set_console_open(not self.o.console_open)
                        elif self.o.console_open:
                            pass                          # Enter and Esc go to the console while it's open
                        elif pc and self.o.chat_open:
                            self.o._set_chat_open(False, "Esc")
                        elif pe and not (self.o.chat_key and self.o.chat_hidden):
                            self.o._set_chat_open(not self.o.chat_open, "Enter")
                        if pcam and not self.o.console_open:
                            self.o._cam_press(self.o.view_key, None)
                self._controllers(now, injecting)          # every 20 ms (was 40): press lengths are measured
                if now - self._cam_check > 30:
                    self._cam_check = now
                    self._load_cam_bindings()
                if tick % 100 == 0 and (self.o.chat_open or self.o.console_open or any(self.o._cam_pos.values())) \
                        and not game_window_open():
                    self.o.chat_open = self.o.console_open = False   # the game closed: next launch starts fresh
                    self.o._cam_pos = {"seat": 0, "foot": 0}
            except Exception:
                pass

    def _load_cam_bindings(self):
        """Read the camera bindings again when actionmaps.xml changes (you rebound something in game)."""
        try:
            lp = self.o.log_path() if callable(self.o.log_path) else self.o.log_path
        except Exception:
            lp = None
        f = actionmaps_path(lp)
        mt = os.path.getmtime(f) if f else None
        if (f, mt) == (self._cam_file, self._cam_mtime):
            return
        self._cam_file, self._cam_mtime = f, mt
        self.cam = camera_bindings(f) if f else {"js": [], "gp": [], "joysticks": {}, "actions": []}

    def _js_slot(self, instance):
        """Which connected winmm controller is the game's jsN. The game numbers its joysticks in the order Windows
        lists them, which is the order of the winmm slots in use; with more sticks plugged in than the game lists
        (or fewer), the button is watched on every one of them (None)."""
        n = len(self.cam.get("joysticks") or {})
        if n and n == len(self._joys) and 1 <= instance <= n:
            return self._joys[instance - 1]
        return None

    def _held_press(self, key, down, was, now, label):
        """A camera button is counted when it's let go, and only if it was held at least cam_min_hold and at most
        cam_max_hold (holding it is for looking around: reWASD's Start + stick, say). A stick button
        barely tapped can close its contact for a moment that Windows sees but the game doesn't act on (Sam's button
        19): counted on the way down, that was a view change in Quantum and none in game. True when it counts."""
        if down and not was:
            self._cam_down[key] = now
            return False
        if was and not down:
            t0 = self._cam_down.pop(key, None)
            held = now - t0 if t0 else 0.0
            need, most = self.o.cam_min_hold, self.o.cam_max_hold
            if held > most:
                self.o._event(f"{label}: camera button held {int(held * 1000)} ms: not counted (a hold, e.g. to look "
                              f"around with the stick, isn't a view change)")
                return False
            if held + 1e-3 >= need:
                return True
            self.o._event(f"{label}: camera button held {int(held * 1000)} ms, under {int(need * 1000)} ms: "
                          f"not counted (too short for the game to change view)")
        return False

    def _cam_edge(self, i, buttons, pov, now=None):
        """Presses of camera bindings on controller slot i (a button let go after a long enough press, or the hat
        coming off it): the set of their action maps' contexts ("seat", "foot", "any"), empty for none."""
        now = now or time.time()
        hit = set()
        pb, pp = self._joy_btn.get(i, 0), self._joy_pov.get(i, 0xFFFF)
        for inst, b, ctx in self.cam["js"]:
            slot = self._js_slot(inst)
            if slot is not None and slot != i:
                continue
            if b[0] == "button":
                bit = 1 << (b[1] - 1)
                if self._held_press(("js", i, "b", b[1]), bool(buttons & bit), bool(pb & bit), now, f"stick button {b[1]}"):
                    hit.add(ctx)
            elif self._held_press(("js", i, "h", b[1], b[2]), pov == b[2], pp == b[2], now, f"stick hat {b[1]}"):
                hit.add(ctx)
        self._joy_btn[i], self._joy_pov[i] = buttons, pov
        return hit

    def _controllers(self, now, injecting=False):
        if now - self._joy_scan > self.JOY_RESCAN_S:
            self._joy_scan = now
            # asking an empty slot is slow-ish in winmm, so only slots that answered are read every 40 ms
            self._joys = [i for i in range(16) if _joy_read(i) is not None]
        active, cam = False, set()
        for i in self._joys:
            r = _joy_read(i)
            if r is None:
                continue
            axes, buttons, pov = r
            prev = self._joy_prev.get(i)
            self._joy_prev[i] = axes
            if self.cam["js"]:
                cam |= {("js", c) for c in self._cam_edge(i, buttons, pov, now)}
            if buttons or pov not in (0xFFFF, 0xFFFFFFFF):
                active = True                             # (axes moving isn't: see quiet_for)
        for i in range(4):
            b = _xinput_buttons(i)
            if b:
                active = True
            if self.cam["gp"]:
                b = _xinput_buttons(i)
                if b is not None:
                    was = self._gp_btn.get(i, 0)
                    self._gp_btn[i] = b
                    cam |= {("gp", ctx) for bit, ctx in self.cam["gp"]
                            if self._held_press(("gp", i, bit), bool(b & bit), bool(was & bit), now, "gamepad button")}
        if active:
            self.last_active = self.joy_last = now
        if cam and not injecting and self.o.view_key != "" and game_in_focus():
            self.o._cam_press("controller", cam)


class ShowLocationSender:
    """Hotkey + timer. configure() can be called any time; changes apply immediately."""

    def __init__(self):
        self.hotkey = ""            # show/hide Quantum: "F9", or "" for off
        self.loc_hotkey = ""        # type /showlocation: "F10", or "" for off
        self.shot_hotkey = ""       # datarunner screenshot of the terminal: "F8", or "" for off
        self.on_shot = None         # set by the app: takes the screenshot, returns a short result
        self.interval = 0           # seconds, 0 = off
        self.open_chat = "enter"    # "enter" = press Enter to open chat first, "none" = chat already open
        self.action = "overlay"     # hotkey: "overlay" = show/hide Quantum over the game, "showlocation" = type it
        self.on_overlay = None      # set by the app: toggles the window, returns a short result
        self.on_focus_game = None   # set by the app: un-pins Quantum and gives the game focus (as F9 hiding it does)
        self.app_in_front = None    # set by the app: True when Quantum is the focused window
        self.qt_only = True         # the timer only runs during quantum travel
        self.on_arrival = False     # ...and optionally sends once when a jump ends
        self.qt_policy = None       # set by the app: -> {"send", "interval", "reason", "arrived"}
        self.chat_key = "F12"       # the game's chat show/hide key, watched so we don't type into hidden chat ("" = off)
        self.chat_hidden = False    # what that key's presses (in game) say about the chat window
        self._refused_at = 0.0      # last send refused because chat looked hidden: a quick second press sends anyway
        self._arrival_sent = None
        # Typing safely (see InputMonitor): automatic sends wait until all of these are clear
        self.view_key = "F4"        # the game's camera view key (1st / 3rd person), watched; "" = don't check
        self.chat_open = False      # the game's chat box looks open (you pressed Enter in game)
        self.console_open = False   # the developer console looks open (the key left of 1, "~", pressed in game)
        self.third_person = False   # the view as Quantum last worked it out (see camera_state)
        self._third_at = 0.0        # when it went to third-person (the wait for it is capped: THIRD_MAX_WAIT)
        # Counting camera presses, in a seat and on foot apart (first-person is 0). The game's views, whatever the
        # input (keyboard, sticks, gamepad): on foot first / third 1 / third 2 (3 presses back to first), in a ship or
        # vehicle first / third (2). Settings can change either, for a patch that changes them.
        self.cam_cycle = {"seat": 2, "foot": 3}
        self.cam_min_hold = 0.06    # s a stick / pad camera button must be held to count (Settings; 0 = any press)
        self.cam_max_hold = 0.4     # s: held longer than this, a camera key or button is a hold (look around), not a press
        self._cam_pos = {"seat": 0, "foot": 0}
        self._cam_ctx = None
        self.context = None         # set by the app: () -> "seat" / "foot" / None (from telemetry, else the log)
        self._chat_refused_at = 0.0
        self._cam_last = 0.0        # when the last camera press was counted (CAM_DEBOUNCE_S)
        # Checking Quantum's typing worked: every /showlocation it types should bring a reading back (the clipboard).
        # None does when it typed into the wrong place: chat hidden, the console open, a view out of step. Then the
        # letters land on key bindings (I is engines off, N the landing gear), so automatic sends stop until you say
        # it's right again (Reset in Settings, or a /showlocation of your own that works).
        self._await = None          # {"at", "reason", "auto"}: typed, waiting for its reading
        self.vehicle_watch = None   # set by the app: telemetry's typing_watch (the ship's switches, letter by letter)
        self.ui_busy = None         # set by the app: () -> why the game's screen is taken (a terminal in use) or None
        self.auto_paused = None     # {"at", "why"}: automatic sends held back after one got no reading
        self._injecting = False     # our own keystrokes are going out: the monitor ignores them
        self.log_path = None        # set by the app: () -> the Game.log path (its folder holds your actionmaps.xml)
        self._pending = None        # an automatic /showlocation waiting for a quiet moment
        # the checks before typing, each can be switched off in Settings if it gets in the way (on by default)
        self.guards = {"caps": True, "chat": True, "camera": True}
        self.chatbox = None         # chatprobe.ChatBox once learned: the chat window is looked at on screen
        self.on_chatbox = None      # set by the app: (dict or None) -> keep the learned chat window in settings
        self._lc = None             # learning: the picture after your last Enter (chat open?) waiting for the close
        self._lc_cand = None        # a chat window learned once, waiting for a second time to agree
        self._miss = None           # a hotkey send that couldn't tell if chat opened: {"before", "at"}
        self._relearn = None        # (closed, open) pictures from a send whose chat window looked different: relearn
        self._lc_busy = False
        self.chat_learn_note = "Open and close chat in game twice (Enter, then Enter or Esc), holding still"
        # Camera views Quantum can't place: seen to be third-person on the screen, but in a situation with two or more
        # third-person views (on foot) it can't tell which one. {context: pressed since?}: after a press it could be
        # first or third, so the row says "Not sure" until chat is next seen open.
        self._cam_unsure = {}
        self._cam_since_seen = {}   # camera presses since chat was last seen open (first-person), per situation
        self._auto_sent_at = 0.0
        self.last_sent = None
        self.last_result = "idle"
        self.events = []            # recent attempts, newest last, shown in Settings for troubleshooting
        # Anti-AFK: while on, a harmless input every 1 to 4 minutes (random), so the game doesn't log you out
        self.afk_hotkey = ""        # toggles it ("" = only from Settings)
        self.afk_on = False
        self.afk_action = "nudge"   # "nudge" = mouse 1 px and back, "f13" = an unbound key, "mobiglas" = F1 twice
        self.afk_focus = False      # bring the game to the front first (otherwise it waits until the game is focused)
        self.afk_min, self.afk_max = 60, 240
        self.afk_next = None
        self.afk_last = None
        self._afk_wake = threading.Event()
        self._lock = threading.Lock()
        self._hk_thread = None
        self._hk_stop = threading.Event()
        self._stop = threading.Event()
        self._timer = threading.Thread(target=self._timer_loop, daemon=True)
        self._timer.start()
        threading.Thread(target=self._afk_loop, daemon=True).start()
        self.monitor = InputMonitor(self)
        threading.Thread(target=self._auto_loop, daemon=True, name="auto-showlocation-queue").start()

    # ------------------------------------------------------------ settings
    def configure_afk(self, hotkey=None, on=None, action=None, focus=None):
        """Anti-AFK settings; the toggle key mustn't clash with the other hotkeys."""
        if action in ("nudge", "f13", "mobiglas"):
            self.afk_action = action
        if focus is not None:
            self.afk_focus = bool(focus)
        if on is not None and bool(on) != self.afk_on:
            self.set_afk(bool(on))                     # logged (Settings > Log) whichever way it was switched
        if hotkey is not None:
            hk = hotkey if hotkey in FKEYS and hotkey not in (self.hotkey, self.loc_hotkey, self.shot_hotkey, self.chat_key) else ""
            if hk != self.afk_hotkey:
                self.afk_hotkey = hk
                self._restart_hotkeys()
        return self.status()

    def set_afk(self, on, quiet=False):
        self.afk_on = bool(on)
        self.afk_next = time.time() + random.uniform(self.afk_min, self.afk_max) if on else None
        self._afk_wake.set()
        if not quiet:
            self._event(f"Anti-AFK {'on: a harmless input every 1 to 4 minutes' if on else 'off'}")
        return self.afk_on

    def _afk_loop(self):
        while not self._stop.is_set():
            self._afk_wake.wait(1)
            self._afk_wake.clear()
            if not self.afk_on or not self.afk_next or time.time() < self.afk_next or not AVAILABLE:
                continue
            if not game_window_open():
                self.afk_next = time.time() + 30
                continue
            if not game_in_focus() and self.afk_focus and self.app_in_front and self.app_in_front() and idle_seconds() < 90:
                # you're using Quantum right now: don't pull the game over it; try again in a minute
                self.last_result = "Anti-AFK: you're using Quantum, so it isn't bringing the game forward yet"
                self.afk_next = time.time() + 60
                continue
            # Bringing the game forward goes through the app when it can: that also un-pins Quantum, so the next F9
            # shows it (left pinned behind a borderless game, F9 took it for showing and "hid" it instead)
            if not game_in_focus() and not (self.afk_focus and ((self.on_focus_game or focus_game)() or game_in_focus())):
                self.last_result = "Anti-AFK: waiting for Star Citizen to be the focused window"
                self.afk_next = time.time() + 15           # tries again soon; keeps well inside the game's timer
                continue
            if foreground_elevated() and not we_are_admin():
                self._event("Anti-AFK: blocked. Star Citizen runs as administrator; restart Quantum as administrator")
                self.afk_next = time.time() + 60
                continue
            if not self.afk_on:
                continue                                   # switched off while it waited or brought the game forward
            try:
                with self._lock:
                    if self.afk_action == "f13":
                        _vk_tap(VK_F13, SC_F13)
                    elif self.afk_action == "mobiglas":
                        # The game polls input once a frame and ignores F1 while the mobiGlas is still
                        # opening: a 50 ms press 0.6 s apart could be missed or leave it open. Hold each
                        # press for a few frames and let it finish opening first.
                        _tap(SC_F1, 0.12)
                        time.sleep(2.5)
                        _tap(SC_F1, 0.12)
                    else:
                        _mouse_nudge()
                self.afk_last = time.time()
                self._event(f"Anti-AFK: {'pressed F13' if self.afk_action == 'f13' else 'opened and closed mobiGlas' if self.afk_action == 'mobiglas' else 'nudged the mouse'}")
            except Exception as e:
                self._event(f"Anti-AFK: couldn't send ({e})")
            self.afk_next = time.time() + random.uniform(self.afk_min, self.afk_max) if self.afk_on else None

    def _restart_hotkeys(self):
        self._stop_hotkey()
        if AVAILABLE and (self.hotkey or self.loc_hotkey or self.shot_hotkey or self.afk_hotkey or (self.chat_key and self.loc_hotkey)):
            self._hk_stop = threading.Event()
            self._hk_thread = threading.Thread(target=self._hotkey_loop, daemon=True)
            self._hk_thread.start()

    def configure(self, hotkey=None, interval=None, open_chat=None, action=None, qt_only=None,
                  loc_hotkey=None, on_arrival=None, shot_hotkey=None, chat_key=None, view_key=None):
        """hotkey = show/hide Quantum, loc_hotkey = type /showlocation ("F1".."F12" or "" for off).
        interval = seconds between automatic /showlocations during quantum travel (0 = off).
        view_key = the game's camera view key, watched for third-person ("" = don't check)."""
        if view_key is not None:
            vk = view_key if view_key in FKEYS else ""
            if vk != self.view_key:
                self.view_key, self.third_person, self._cam_pos = vk, False, {"seat": 0, "foot": 0}
        if qt_only is not None:
            self.qt_only = True               # "always" mode was dropped: quantum travel only
        if on_arrival is not None:
            self.on_arrival = bool(on_arrival)
        if action == "showlocation" and hotkey and loc_hotkey is None:
            loc_hotkey, hotkey = hotkey, ""   # old single-hotkey setting that typed /showlocation
        if interval is not None:
            self.interval = max(0, int(interval))
            if self.interval and self.interval < 5:
                self.interval = 5                   # typing takes about a second; don't flood the chat
        if open_chat in ("enter", "none"):
            self.open_chat = open_chat
        new_hk = hotkey if hotkey is not None else self.hotkey
        new_loc = loc_hotkey if loc_hotkey is not None else self.loc_hotkey
        new_hk = new_hk if new_hk in FKEYS else ""
        new_loc = new_loc if new_loc in FKEYS and new_loc != new_hk else ""
        new_shot = shot_hotkey if shot_hotkey is not None else self.shot_hotkey
        new_shot = new_shot if new_shot in FKEYS and new_shot not in (new_hk, new_loc) else ""
        new_chat = chat_key if chat_key is not None else self.chat_key
        new_chat = new_chat if new_chat in FKEYS and new_chat not in (new_hk, new_loc, new_shot) else ""
        if self.afk_hotkey in (new_hk, new_loc, new_shot, new_chat):
            self.afk_hotkey = ""                     # a key just given to something else
        if new_chat != self.chat_key:
            self.chat_hidden = False
        keys = (new_hk, new_loc, new_shot)
        watch_chat = bool(new_chat and new_loc)      # only matters when Quantum types /showlocation
        if keys != (self.hotkey, self.loc_hotkey, self.shot_hotkey) or new_chat != self.chat_key or \
                (AVAILABLE and not self._hk_thread and any(keys)):
            self._stop_hotkey()
            self.hotkey, self.loc_hotkey, self.shot_hotkey = keys
            self.chat_key = new_chat
            if (any(keys) or watch_chat or self.afk_hotkey) and AVAILABLE:
                self._hk_stop = threading.Event()
                self._hk_thread = threading.Thread(target=self._hotkey_loop, daemon=True)
                self._hk_thread.start()

    def _event(self, text):
        self.last_result = text
        self.events = (self.events + [{"t": time.time(), "text": text}])[-8:]
        return text

    def status(self):
        self._check_reading()
        return {"available": AVAILABLE, "hotkey": self.hotkey, "loc_hotkey": self.loc_hotkey,
                "shot_hotkey": self.shot_hotkey, "chat_key": self.chat_key, "chat_hidden": self.chat_hidden,
                "interval": self.interval, "qt_only": True, "on_arrival": self.on_arrival,
                "open_chat": self.open_chat, "last_sent": self.last_sent, "last_result": self.last_result,
                "guards": dict(self.guards),
                "view_key": self.view_key, "chat_open": self.chat_open, "console_open": self.console_open, "third_person": self.camera_state()[0],
                "cam_cycle": dict(self.cam_cycle), "cam_context": self._cam_ctx, "cam_min_ms": int(round(self.cam_min_hold * 1000)),
                "caps_lock": caps_lock_on() if AVAILABLE else False,
                "auto_paused": self.auto_paused,
                "chatbox": ({"learned_at": self.chatbox.learned_at, "scores": self.chatbox.scores,
                             "window": list(self.chatbox.window or [])} if self.chatbox else None),
                "chat_learn": self.chat_learn_note if self.chatbox is None else "",
                "camera_unsure": bool(self._cam_unsure.get(self._cam_ctx or "foot")),
                "cam_bindings": {"actions": list(self.monitor.cam.get("actions") or []),
                                 "js": [f"js{i}_{'button' + str(b[1]) if b[0] == 'button' else 'hat' + str(b[1])}" for i, b, *_ in self.monitor.cam.get("js") or []],
                                 "gp": len(self.monitor.cam.get("gp") or [])},
                "pending": ({"reason": self._pending["reason"], "since": self._pending["at"], "why": self._pending.get("why")}
                            if self._pending else None),
                "events": self.events, "admin": we_are_admin() if AVAILABLE else False,
                "afk": {"hotkey": self.afk_hotkey, "on": self.afk_on, "action": self.afk_action, "focus": self.afk_focus,
                        "next": self.afk_next, "last": self.afk_last}}

    def shutdown(self):
        self._stop.set()
        self._stop_hotkey()

    # ------------------------------------------------------------ sending
    # ------------------------------------------------------------ automatic sends: wait for a quiet moment
    QUIET_S = 1.5               # no input from anything for this long before Quantum types for you
    CAM_DEBOUNCE_S = 0.15       # camera presses closer together than this are one press (a chattering contact)
    ENTER_DEBOUNCE_S = 0.12     # the same for Enter / Esc
    READING_WAIT_S = 8          # after typing /showlocation, a reading should come back within this
    MISS_PAUSE = 1              # automatic sends that got no reading back before they're paused (see _check_reading)
    THIRD_MAX_WAIT = 45         # s an automatic send holds off for third-person before it goes anyway
    AUTO_MAX_WAIT = 180         # s a queued automatic send waits before it's dropped (you were busy throughout)

    def _set_chat_open(self, on, why=""):
        if on != self.chat_open:
            self.chat_open = on
            self._event(f"{why}: chat {'open' if on else 'closed'} in game")

    def _set_console_open(self, on):
        if on != self.console_open:
            self.console_open = on
            self._event(f"~: developer console {'open' if on else 'closed'} in game")

    def _set_third_person(self, on, how=None):
        if on and not self.third_person:
            self._third_at = time.time()
        self.third_person = on
        if not on:
            self._third_at = 0.0
        if how:
            self._event(f"{how}: camera {'third-person' if on else 'first-person'} (as far as Quantum can tell)")

    def _seen_chat_window(self, is_open=True):
        """The chat window was seen on screen: so the game is in first-person with chat showing (it can't open in
        third-person or with chat hidden). What Quantum had guessed from key presses is put right."""
        fixed = []
        self._cam_since_seen = {}
        if self._cam_unsure:
            self._cam_unsure = {}
        if self.third_person or any(self._cam_pos.values()):
            self._cam_pos = {"seat": 0, "foot": 0}
            self._set_third_person(False)
            fixed.append("first-person")
        if self.chat_hidden:
            self.chat_hidden = False
            fixed.append("chat showing")
        if self.chat_open != is_open:
            self.chat_open = is_open
            fixed.append("chat open" if is_open else "chat closed")
        if self.auto_paused and self.chatbox is not None:
            self.auto_paused = None                   # paused for being out of step: it's in step now
            fixed.append("automatic sends going again")
        if fixed:
            self._event("seen on screen: " + ", ".join(fixed))

    def _seen_no_chat(self):
        """Quantum saw chat closed, pressed Enter, and no chat window came up: third-person, chat hidden (F12), or the
        window wasn't recognised (a bright or busy view). Which one the screen can't tell, so nothing is guessed: the
        camera row says "Not sure" until chat is next seen open, and the counted view is left as it was. (Guessing
        third-person used to flip the row the wrong way round whenever it was really chat hidden or a missed look.)"""
        ctx = self._context() or self._cam_ctx or "foot"
        self._sync_ctx(ctx)
        if not self._cam_unsure.get(ctx):
            self._cam_unsure[ctx] = True
            self._event("seen on screen: chat didn't open after Enter (third-person, chat hidden, or not recognised): "
                        "camera view not sure until chat is seen open")

    def _look_after_key(self):
        """You pressed Enter in game: look whether chat came up, and put the guessed state right if it did."""
        def go():
            time.sleep(self.LEARN_PAUSE)
            if game_in_focus() and self.chat_on_screen():
                self._seen_chat_window(True)
        threading.Thread(target=go, daemon=True, name="chat-look").start()

    def set_guards(self, guards):
        """Settings: turn the Caps Lock, chat and camera checks on or off."""
        for k, v in (guards or {}).items():
            if k in self.guards and v is not None:
                self.guards[k] = bool(v)

    # ------------------------------------------------------------ the chat box, looked at on screen (chatprobe.py)
    def set_chatbox(self, d):
        """Settings: the learned chat box (ChatBox.to_dict()), or None to forget it."""
        from game import chatprobe
        self.chatbox = chatprobe.ChatBox.from_dict(d) if d else None

    def _probe(self):
        """The learned chat box when it's in use: learned, the chat check on, and Windows."""
        return self.chatbox if self.chatbox is not None and self.guards.get("chat", True) and AVAILABLE else None

    def chat_on_screen(self):
        """True / False: whether the chat box is open on screen right now. None: can't look (not learned, no game)."""
        probe = self._probe()
        if not probe:
            return None
        try:
            from game import chatprobe
            h = find_game_window()
            if not h:
                return None
            part, _size = chatprobe.grab_box(h, probe)
            return probe.is_open(part, is_part=True)
        except Exception:
            return None

    # Learned in the background from your own chat use: after you press Enter in game a picture is taken (chat open),
    # after the Enter or Esc that closes it two more (closed). Two such times that agree, and the chat window is known.
    LEARN_PAUSE = 0.5           # s after the key: the game has drawn the change (and finished any fade) by then
    LEARN_PAIR_S = 120          # the closing key must come within this of the opening one

    def _chat_key_seen(self, key):
        """InputMonitor: you pressed Enter or Esc in game (not Quantum's own keys)."""
        if self.chatbox is not None:
            if key == "enter" and AVAILABLE and not self._injecting:
                self._look_after_key()
            return
        if self._lc_busy or not AVAILABLE:
            return
        if key == "esc" and self._lc is None:
            return                                    # Esc with nothing open to close
        self._lc_busy = True
        threading.Thread(target=self._learn_step, daemon=True, name="chat-learn").start()

    def _learn_step(self):
        from game import chatprobe
        try:
            if chatprobe.Image is None:
                return
            time.sleep(self.LEARN_PAUSE)
            h = find_game_window()
            if not h or not game_in_focus():
                self._lc = None
                return
            now = time.time()
            pic = chatprobe.gray(chatprobe.grab_window(h))
            if chatprobe.looks_black(pic):
                self._lc = None
                return
            lc = self._lc
            if lc is None or now - lc["at"] > self.LEARN_PAIR_S or pic.size != lc["open"].size:
                self._lc = {"open": pic, "at": now}   # this key opened chat (if it didn't, the check below says so)
                return
            self._lc = None
            time.sleep(0.25)
            pic2 = chatprobe.gray(chatprobe.grab_window(h))
            try:
                box = chatprobe.learn([pic], [lc["open"]], [pic2])
            except chatprobe.ProbeError as e:
                # moving, chat hidden, or out of step: wait for a cleaner one
                self._learn_note(f"not this time: {e}")
                return
            cand = self._lc_cand
            if cand and cand[0].window == box.window and \
                    cand[0].is_open(lc["open"]) and not cand[0].is_open(pic) and \
                    box.is_open(cand[1]) and not box.is_open(cand[2]):
                self._lc_cand = None
                self._use_chatbox(box, "learned from your chat")
            else:
                self._learn_note("seen once" + (" (didn't match the time before, so starting over)" if cand else "")
                                 + ": open and close chat once more")
                self._lc_cand = (box, lc["open"], pic)
        except Exception as e:
            self._lc = None
            self._learn_note(f"couldn't read the screen ({e})")
        finally:
            self._lc_busy = False

    def _learn_open_picture(self):
        """Quantum's own send, chat window not learned yet: a picture of the chat box open, before typing (it waits
        for the window to finish drawing, about a third of a second more, only until it's learned). After the send's
        last Enter closes chat, _learn_step takes the closed pictures and learns from the three."""
        from game import chatprobe
        if self.chatbox is not None or self._lc_busy or chatprobe.Image is None:
            return
        try:
            time.sleep(max(0.0, self.LEARN_PAUSE - 0.18))
            h = find_game_window()
            pic = chatprobe.gray(chatprobe.grab_window(h)) if h else None
            if pic is not None and not chatprobe.looks_black(pic):
                self._lc = {"open": pic, "at": time.time(), "ours": True}
        except Exception:
            self._lc = None

    def _learn_note(self, text):
        self.chat_learn_note = text[:1].upper() + text[1:]
        self._event("learning the chat window: " + text)

    def _use_chatbox(self, box, how):
        self.chatbox = box
        if self.on_chatbox:
            try:
                self.on_chatbox(box.to_dict() if box else None)
            except Exception:
                pass
        if box:
            self.chat_learn_note = ""
            self._event(f"chat window {how}: /showlocation is now typed once it's seen open (scores {box.scores})")
        else:
            self.chat_learn_note = f"Forgotten ({how}): open and close chat in game twice to learn it again"
            self._event(f"chat window forgotten ({how}): learning it again from your next chats")

    def learn_chat_box(self):
        """Settings > Hotkeys > Learn: bring the game to the front, picture it with chat closed, press Enter, picture it
        open, press Esc, picture it closed again, and work out where the chat box is. -> {"ok", "chatbox"} or
        {"ok": False, "error"}. Takes about two seconds; don't touch anything meanwhile."""
        if not AVAILABLE:
            return {"ok": False, "error": "Only works on Windows"}
        from game import chatprobe
        if chatprobe.Image is None:
            return {"ok": False, "error": "Pillow isn't installed (pip install Pillow)"}
        h = find_game_window()
        if not h:
            return {"ok": False, "error": "Star Citizen isn't open"}
        if not game_in_focus():
            try:
                (self.on_focus_game or focus_game)()
            except Exception:
                pass
            time.sleep(0.6)
        if not game_in_focus():
            return {"ok": False, "error": "Couldn't bring Star Citizen to the front. Click into the game, then press "
                                          "Learn again within a few seconds (or use the hotkey)"}
        if foreground_elevated() and not we_are_admin():
            return {"ok": False, "error": "Star Citizen runs as administrator: restart Quantum as administrator"}
        if caps_lock_on():
            return {"ok": False, "error": "Turn Caps Lock off first"}
        if not self._lock.acquire(timeout=2):
            return {"ok": False, "error": "Busy typing; try again"}
        self._injecting = True
        try:
            def shots():
                out = []
                for _ in range(3):
                    out.append(chatprobe.grab_window(h))
                    time.sleep(0.08)
                return out
            time.sleep(0.25)
            closed = shots()
            if chatprobe.looks_black(closed[0]):
                return {"ok": False, "error": "The game's picture comes back black: switch Star Citizen to Borderless "
                                              "(Settings > Graphics > Window Mode) and learn again"}
            _tap(SC_ENTER)
            time.sleep(0.4)
            opened = shots()
            _tap(0x01)                                 # Esc: close chat again
            time.sleep(0.4)
            again = shots()
            box = chatprobe.learn(closed, opened, again)
        except chatprobe.ProbeError as e:
            return {"ok": False, "error": str(e)}
        except Exception as e:
            return {"ok": False, "error": f"Couldn't read the screen ({e})"}
        finally:
            time.sleep(0.06)
            self._injecting = False
            self._lock.release()
        self._use_chatbox(box, "learned")
        self.chat_open = self.chat_hidden = False      # chat is showing (it just opened) and closed again
        return {"ok": True, "chatbox": box.to_dict()}

    def set_cam_cycle(self, cycles):
        """How many presses bring you back to first-person: {"seat"/"foot": 2..6}."""
        for ctx, v in (cycles or {}).items():
            if ctx in ("seat", "foot") and v is not None:
                try:
                    self.cam_cycle[ctx] = max(2, min(6, int(v)))
                    self._cam_pos[ctx] %= self.cam_cycle[ctx]
                except (TypeError, ValueError):
                    pass

    def _context(self):
        try:
            c = self.context() if self.context else None
        except Exception:
            c = None
        return c if c in ("seat", "foot") else None

    def _cam_press(self, how, presses):
        """A press of a camera key or button. presses: {(input "js"/"gp", the action map's context "seat"/"foot"/"any")},
        None for the keyboard key (it works everywhere). A button bound only for the other situation (your stick's
        camera button while you're on foot) isn't counted: in game it does nothing there."""
        now = time.time()
        # A press within CAM_DEBOUNCE_S of the last one counted is the same press: a stick or pad button that's
        # worn or only half pressed chatters (down-up-down in a few ms) and used to count twice or more, leaving
        # Quantum a view out of step with the game.
        if now - self._cam_last < self.CAM_DEBOUNCE_S:
            self._event(f"{how}: camera press ignored, it came {int((now - self._cam_last) * 1000)} ms after the last one "
                        f"(a button bouncing, not a new press)")
            return
        self._cam_last = now
        cur = self._context()
        if presses:
            ok = sorted(p for p in presses if p[1] == "any" or not cur or p[1] == cur)
            if not ok:
                self._event(f"{how}: camera button ignored, it isn't bound {'on foot' if cur == 'foot' else 'in a seat'}")
                return
            dev, bctx = ok[0]
        else:
            dev, bctx = "kb", None
        ctx = cur or (bctx if bctx in ("seat", "foot") else None) or "foot"
        how = {"js": "stick", "gp": "gamepad"}.get(dev, how)
        self._sync_ctx(ctx)
        n = self.cam_cycle.get(ctx, 2)
        pos = self._cam_pos[ctx]
        # a toggle (2) from any third-person view goes back to first; a cycle steps on to the next view
        self._cam_pos[ctx] = pos = (0 if pos else 1) if n == 2 else (pos + 1) % n
        self._set_third_person(pos != 0, None)
        if self._cam_unsure.get(ctx):
            self._event(f"{how}: camera press {'in a seat' if ctx == 'seat' else 'on foot'}: view still not sure "
                        f"(known again once chat is seen open)")
            return
        if self.chatbox is not None and ctx == "foot":
            # On foot the game reports standing and lying in a bed alike, and they cycle differently (first and two
            # third-person views standing, first and one lying). The first press from first-person is third-person
            # either way; after a second it could be either, so it's "not sure" until chat is seen open again.
            k = self._cam_since_seen.get(ctx, 0) + 1
            self._cam_since_seen[ctx] = k
            if k >= 2:
                self._cam_unsure[ctx] = True
                self._event(f"{how}: camera press on foot: first- or third-person depends on standing or lying down, "
                            f"which the game doesn't say: not sure until chat is seen open")
                return
        self._event(f"{how}: camera {'first-person' if not pos else 'third-person' + (f' (view {pos} of {n - 1})' if n > 2 else '')}"
                    f" {'in a seat' if ctx == 'seat' else 'on foot'} (counted)")

    def _sync_ctx(self, ctx):
        """Getting into or out of a seat starts that situation's count again at first-person, the way the game does."""
        if ctx and ctx != self._cam_ctx:
            if self._cam_ctx is not None:
                self._cam_pos[ctx] = 0
                self._cam_unsure.pop(ctx, None)       # getting in or out starts at first-person
                self._cam_since_seen.pop(ctx, None)
            self._cam_ctx = ctx

    def camera_state(self):
        """(third-person?, "counted"): from your camera presses (the game doesn't log or stream the view)."""
        ctx = self._context()
        self._sync_ctx(ctx)
        on = bool(self._cam_pos.get(ctx or self._cam_ctx or "foot"))
        self._set_third_person(on)
        return on, "counted"

    def auto_block(self):
        """Why an automatic /showlocation can't be typed right now, or None when it can."""
        self._check_reading()
        if self.auto_paused:
            return ("paused: the last automatic /showlocation got no reading back, so Quantum's chat or camera view may "
                    "be out of step with the game. Check them in Settings > Hotkeys and press Reset, or type a "
                    "/showlocation yourself")
        if not game_in_focus():
            return "waiting for Star Citizen to be the focused window"
        if foreground_elevated() and not we_are_admin():
            return "blocked: Star Citizen runs as administrator, restart Quantum as administrator"
        if self.guards["caps"] and caps_lock_on():
            return "waiting: Caps Lock is on"
        probe = self._probe()
        if self.guards["chat"] and not probe and self.chat_key and self.chat_hidden:
            return f"waiting: chat looks hidden (press {self.chat_key} in game)"
        if self.guards["chat"] and self.console_open:
            return "waiting: the developer console looks open (press ~ in game to close it)"
        if self.guards["chat"] and not probe and self.open_chat == "enter" and self.chat_open:
            return "waiting: chat looks open (press Enter or Esc in game to close it)"
        if probe and self.open_chat == "enter" and self.chat_on_screen():
            self._seen_chat_window(True)
            return "waiting: chat is open in game (you're typing a message?)"
        try:
            busy = self.ui_busy() if self.ui_busy else None
        except Exception:
            busy = None
        if busy:
            # At a terminal (the freight elevator's, say) Enter goes to the terminal, not chat: the send used to press
            # Enter there, see no chat, call the camera "Not sure" and press Enter again every few seconds
            return f"waiting: {busy}"
        q = self.monitor.quiet_for()
        if q < self.QUIET_S:
            return "waiting for you to stop pressing buttons"
        third, _ = self.camera_state()
        if self.guards["camera"] and not probe and third and self.view_key and time.time() - self._third_at < self.THIRD_MAX_WAIT:
            return f"waiting: third-person view (press {self.view_key} for first-person)"
        return None

    def request_auto(self, reason):
        """Queue an automatic /showlocation: typed once nothing's in the way (auto_block). One event, one
        send: a request while one waits is the same one. (Which events are the same one is decided where they're
        asked for: api_telemetry's jump's end / entering the air.)"""
        now = time.time()
        if self._pending:
            self._pending["reason"] += f" + {reason.replace('auto: ', '')}"
            return "merged"
        self._pending = {"reason": reason, "at": now}
        return "queued"

    def _auto_loop(self):
        while not self._stop.wait(0.2):
            p = self._pending
            if not p or not AVAILABLE:
                continue
            if time.time() < p.get("retry_at", 0):
                continue
            if time.time() - p["at"] > self.AUTO_MAX_WAIT:
                self._pending = None
                self._event(f"{p['reason']}: dropped, never a quiet moment in {self.AUTO_MAX_WAIT // 60} minutes "
                            f"({p.get('why') or 'busy'})")
                continue
            why = self.auto_block()
            if why:
                if why != p.get("why"):
                    p["why"] = why
                    self.last_result = f"{p['reason']}: {why}"
                continue
            self._pending = None
            r = self.send(p["reason"], auto=True)
            if r and "typed" in r:
                self._auto_sent_at = time.time()
            elif r == "busy" or (r and "waiting" in r and not r.startswith("waiting: screen dark")):
                self._pending = p                  # lost a race with your own press: try again
            elif r and r.startswith("waiting: screen dark"):
                p["retry_at"], p["why"] = time.time() + self.DARK_RETRY_S, "the screen is dark (downed?)"
                self._pending = p                  # nothing was pressed: look again in a moment
            elif r and "didn't come up" in r and p.get("tries", 0) < (self.DEATH_RETRY_MAX if self._is_death(p)
                                                                         else self.CHAT_RETRY_MAX):
                # Enter brought no chat window: third-person, chat hidden, or a menu up. Enter did nothing there, so
                # try again in a while (until AUTO_MAX_WAIT), rather than dropping the send.
                p["tries"] = p.get("tries", 0) + 1
                p["retry_at"], p["why"] = time.time() + self.CHAT_RETRY_S, "chat window didn't open (third-person or hidden?)"
                self._pending = p

    def send(self, reason="hotkey", auto=False):
        """Type the command, if the game is the focused window. Returns a short result string.
        auto: an automatic send (request_auto), checked again right before typing."""
        if not AVAILABLE:
            return self._event("Only works on Windows")
        title = foreground_title()
        if not game_in_focus():
            return self._event(f"{reason}: skipped, the focused window was “{title or 'nothing'}”, not Star Citizen")
        if auto:
            why = self.auto_block()
            if why:
                self.last_result = f"{reason}: {why}"
                return f"waiting: {why}"
        if self.guards["caps"] and caps_lock_on():
            # typed with Caps Lock on, it reads /SHOWLOCATION: the game doesn't know that command
            return self._event(f"{reason}: skipped, Caps Lock is on. Turn it off and press again")
        if not auto and self.guards["chat"] and self.console_open:
            now = time.time()
            if reason == self.loc_hotkey and now - self._chat_refused_at < 4:
                self.console_open = False             # pressed twice: you know it's closed
            else:
                if reason == self.loc_hotkey:
                    self._chat_refused_at = now
                return self._event(f"{reason}: skipped, the developer console looks open (you pressed ~). Close it "
                                   f"with ~, then try again. If it isn't open, press {reason} twice to send anyway")
        probe = self._probe() if self.open_chat == "enter" else None
        if not auto and not probe and self.guards["chat"] and self.open_chat == "enter" and self.chat_open:
            now = time.time()
            if reason == self.loc_hotkey and now - self._chat_refused_at < 4:
                self.chat_open = False                # pressed twice: you know chat is closed
            else:
                if reason == self.loc_hotkey:
                    self._chat_refused_at = now
                # Enter would close the open chat box, then the letters would land on key bindings
                tip = f" If it isn't, press {reason} twice to send anyway" if reason == self.loc_hotkey else ""
                return self._event(f"{reason}: skipped, chat looks open in game (you pressed Enter). Close it "
                                   f"with Enter or Esc, then try again.{tip}")
        if foreground_elevated() and not we_are_admin():
            # Windows (UIPI) silently drops keystrokes sent to a program with higher rights.
            return self._event(f"{reason}: blocked. Star Citizen is running as administrator, so Windows "
                               "discards Quantum's keystrokes. Restart Quantum as administrator")
        if not probe and self.guards["chat"] and self.chat_key and self.chat_hidden:
            now = time.time()
            if reason == self.loc_hotkey and now - self._refused_at < 4:
                self.chat_hidden = False              # pressed twice: you know chat is showing
            else:
                if reason == self.loc_hotkey:
                    self._refused_at = now
                tip = (f" If chat is showing, press {reason} twice to send anyway" if reason == self.loc_hotkey else "")
                return self._event(f"{reason}: skipped, chat looks hidden (you pressed {self.chat_key}). Press "
                                   f"{self.chat_key} to show chat, then try again.{tip}")
        if not self._lock.acquire(blocking=False):
            return "busy"
        self._injecting = True
        try:
            miss = getattr(self, "_miss", None)
            if probe and miss and reason == self.loc_hotkey and time.time() - miss["at"] < self.MISS_AGAIN_S:
                self._relearn = None
                self._typed_into_open(reason, probe)
            elif probe:
                self._relearn = None
                self._miss = None
                stop = self._open_chat_seen(reason, probe)
                if stop:
                    return stop
                if self._relearn:
                    stop = self._type_checked(reason)  # recognised only by the comparison: check each letter in a ship
                    if stop:
                        self._relearn = None
                        return stop
                else:
                    _type(COMMAND, gap=0)             # the box is open on screen: all at once
            else:
                if self.open_chat == "enter":
                    _tap(SC_ENTER)
                    time.sleep(0.18)                  # give the chat box a moment to take focus
                    self._learn_open_picture()        # not learned yet: this send teaches it (until it's learned)
                stop = self._type_checked(reason)
                if stop:
                    self._lc = None
                    return stop
            time.sleep(0.05)
            _tap(SC_ENTER)
            if probe and self._relearn:
                self._relearn_after_send()
            if not probe and self._lc is not None and self._lc.get("ours"):
                self._lc_busy = True                  # the closing pictures, after the chat box closes
                threading.Thread(target=self._learn_step, daemon=True, name="chat-learn").start()
            self.last_sent = time.time()
            if self.open_chat == "enter":
                self.chat_open = False                # sent: the game closes the chat box
            self._await = {"at": self.last_sent, "reason": reason, "auto": bool(auto)}
            return self._event(f"{reason}: typed /showlocation into Star Citizen")
        finally:
            time.sleep(0.06)                          # the last key-up reaches the monitor as ours, not yours
            self._injecting = False
            self._lock.release()

    CHAT_OPEN_WAIT = 1.2        # s: after Enter, the chat window should be on screen within this (it fades in; typing
                                # starts the moment it's seen, so this only matters when it doesn't come up)
    CHAT_RETRY_S = 6            # s: an automatic send whose chat window didn't open tries again after this
    CHAT_RETRY_MAX = 5          # ...this many times at most (each try is one Enter press in game), then it's dropped
    DEATH_RETRY_MAX = 25        # ...for a death's send: you can be downed for minutes, the screen fading in and out
                                # (25 tries 6 s apart fits in AUTO_MAX_WAIT)
    DARK_RETRY_S = 0.5          # s: the screen was (nearly) black, so Enter wasn't pressed: look again this soon

    @staticmethod
    def _is_death(p):
        return "downed or killed" in (p or {}).get("reason", "")

    def _open_chat_seen(self, reason, probe):
        """Press Enter and watch the chat box come up on screen. -> None when it's open (type now), else the result.
        Nothing is typed unless the box is seen, so no letter can land on a key binding."""
        from game import chatprobe
        h = find_game_window()
        try:
            part, size = chatprobe.grab_box(h, probe)
        except Exception as e:
            return self._event(f"{reason}: skipped, couldn't look at the chat box ({e})")
        try:
            dark = chatprobe.looks_black(chatprobe.grab_window(h))
        except Exception:
            dark = False
        if dark:
            # Downed, the screen fades to black now and then: nothing can be seen, so nothing is pressed. An automatic
            # send waits for it to come back (_auto_loop); your own hotkey press is told why.
            self.last_result = f"{reason}: waiting, the screen is dark"
            return "waiting: screen dark"
        if probe.is_open(part, is_part=True):
            self._seen_chat_window(True)
            return self._event(f"{reason}: skipped, chat is already open in game (typing a message?). Send or close it "
                               f"(Enter / Esc), then try again")
        try:
            before = chatprobe.grab_window(h)         # chat closed: kept to relearn the window if it isn't recognised
        except Exception:
            before = None
        try:
            s0 = probe.scores_of(part, is_part=True)  # the same spot just before Enter: what the scene alone scores
        except Exception:
            s0 = None
        _tap(SC_ENTER)
        t_end = time.time() + self.CHAT_OPEN_WAIT
        best = (-1.0, -1.0)
        rose = 0
        while time.time() < t_end:
            time.sleep(0.025)
            try:
                part, size = chatprobe.grab_box(h, probe)
            except Exception:
                continue
            try:
                sc = probe.scores_of(part, is_part=True)
                best = max(best, sc)
            except Exception:
                sc = None
            if probe.is_open(part, is_part=True):
                self._seen_chat_window(True)          # (send() marks it closed again after the final Enter)
                time.sleep(0.03)                      # the box has the keyboard a frame after it's drawn
                return None
            # Not over the learned cut, but clearly up on what the same spot scored a moment ago, the window AND its
            # buttons, two frames running: chat came up over a brighter or busier scene than it was learned on (on
            # foot outside, after a quantum jump). Same scene, same second: only the chat window explains the rise.
            if sc and s0 and self._rose(sc, s0, probe):
                rose += 1
                if rose >= 2 and before is not None:
                    try:
                        self._relearn = (before, chatprobe.grab_window(h))
                    except Exception:
                        self._relearn = None
                    self._seen_chat_window(True)
                    self._event(f"{reason}: chat opened over a different scene than it was learned on (scores "
                                f"{sc[0]:.2f}/{sc[1]:.2f}, {s0[0]:.2f}/{s0[1]:.2f} before Enter): typing, and learning "
                                f"the chat window again from here")
                    time.sleep(0.03)
                    return None
            else:
                rose = 0
        resized = probe.window and tuple(size) != tuple(probe.window)
        if not resized and before is not None and self._seen_open_anyway(h, before, probe, reason):
            return None                               # it did open, it just looks different now: type, then relearn
        self._await = None
        if resized:
            self._use_chatbox(None, "the game's window size changed")
        else:
            self._seen_no_chat()
        need = f"{probe.threshold}" + (f" / {probe.btn_threshold}" if probe.btn_threshold is not None else "")
        self._event(f"chat window look: best seen {best[0]:.2f} / {best[1]:.2f}, needs {need} (window / buttons)"
                    + (f", {s0[0]:.2f} / {s0[1]:.2f} before Enter" if s0 else ""))
        if not resized and before is not None and reason == self.loc_hotkey:
            # You pressed the hotkey and can see the screen: if chat did open, the same key again types into it
            self._miss = {"before": before, "at": time.time()}
            return self._event(f"{reason}: chat opened? Quantum couldn't tell, so nothing was typed. If chat is open, "
                               f"press {reason} again within {self.MISS_AGAIN_S} s: it types /showlocation into it "
                               f"and learns how chat looks here. If chat isn't open, don't press it again")
        return self._event(f"{reason}: skipped, the chat box didn't come up after Enter, so nothing was typed. "
                           + ("The game's window size changed since the chat window was learned: Quantum learns it "
                              "again from your next chats" if resized else
                              f"Third-person, or chat hidden ({self.chat_key or 'F12'})? If chat did open, it wasn't "
                              f"recognised: Relearn it in Settings > Hotkeys"))

    MISS_AGAIN_S = 6            # s: the hotkey pressed again this soon after a send that couldn't tell = "chat is open"
    RISE_WHOLE = 0.10           # how much the window's score must rise over the pre-Enter scene to count as opening
    RISE_BTN = 0.12             # ...and its X / pin buttons' score, when the learned window has them

    def _rose(self, sc, s0, probe):
        """Chat came up, judged against the same spot a moment before Enter instead of the learned cut-off."""
        if sc[0] - s0[0] < self.RISE_WHOLE or sc[0] < probe.threshold * 0.5:
            return False
        if probe.btn_threshold is not None and (sc[1] - s0[1] < self.RISE_BTN or sc[1] < probe.btn_threshold * 0.5):
            return False
        return True

    def _typed_into_open(self, reason, probe):
        """The hotkey again after a send that couldn't tell whether chat opened: you can see it's open, so type
        /showlocation into it (no Enter first) and learn this look of the chat window from it."""
        from game import chatprobe
        miss, self._miss = self._miss, None
        try:
            opened = chatprobe.grab_window(find_game_window())
        except Exception:
            opened = None
        _type(COMMAND, gap=0)
        if opened is not None:
            self._relearn = (miss["before"], opened)
        self._seen_chat_window(True)
        self._event(f"{reason}: pressed again, so chat is open: typed /showlocation into it")
        return None

    RELEARN_OVERLAP = 0.35      # the box that appeared after Enter must sit on the learned one at least this much

    def _seen_open_anyway(self, h, before, probe, reason):
        """Enter didn't bring up a chat window that matches the learned one. Often it did open and only looks a little
        different (after a quantum jump the HUD and lighting change, or the view behind it moved): before, nothing was
        typed and chat was left open, and only Relearn in Settings fixed it. Now the pictures from just before and just
        after Enter are compared: a chat-like window appearing where the learned one sits means chat is open, so
        /showlocation is typed, and the chat window is learned again from this send. True: chat is open, type now."""
        from game import chatprobe
        try:
            after = chatprobe.grab_window(h)
            if chatprobe.looks_black(after) or after.size != before.size:
                return False
            box = chatprobe.learn([before], [after], [before])
        except Exception:
            return False                              # no new window there: it really didn't open
        a, b = box.box, probe.box
        ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0])) * max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
        area = min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])) or 1
        if ix / area < self.RELEARN_OVERLAP:
            return False                              # something else appeared (a menu, a hail): not the chat window
        self._relearn = (before, after)
        self._seen_chat_window(True)
        self._event(f"{reason}: chat opened but looked different from the learned window: typing anyway, and learning "
                    f"the chat window again from this send")
        return True

    def _relearn_after_send(self):
        """After a send that _seen_open_anyway let through: Enter closed chat again, so picture it closed and learn
        the window from the three pictures. The learned window is replaced only if this one learns cleanly."""
        rl, self._relearn = getattr(self, "_relearn", None), None
        if not rl:
            return
        def go():
            from game import chatprobe
            try:
                time.sleep(self.LEARN_PAUSE)
                h = find_game_window()
                if not h:
                    return
                again = chatprobe.grab_window(h)
                box = chatprobe.learn([rl[0]], [rl[1]], [again])
                self._use_chatbox(box, "relearned by itself after a send it didn't recognise")
            except Exception as e:
                self._event(f"chat window not relearned this time ({e}); it'll try again on the next miss")
        threading.Thread(target=go, daemon=True, name="chat-relearn").start()

    # ------------------------------------------------------------ typing, checked against your ship
    TYPE_FRAMES = 2             # new telemetry frames to wait for after each letter (about 100-140 ms at 14-20 fps)
    TYPE_FRAME_WAIT = 0.35      # s: no frame by then, stop (can't check, so don't carry on blind)

    def _type_checked(self, reason):
        """Type /showlocation. In a vehicle with telemetry coming in, a letter at a time: after each, wait for the game's
        next frames and compare the ship's switches (lights, gear, power to engines / shields / weapons, coupled,
        cruise, NAV/SCM). In the chat box a letter changes none of them. If one changes, the chat box wasn't open and
        the letters are going to your key bindings: stop there, before the rest go (with the default keys the first
        o is shields and l the lights, well before i and n), and press that same letter once more, which flips the
        switch back. The whole thing takes about a second and a half instead of a third of one.
        On foot, or without telemetry, it types the whole thing at once as before. -> None when typed, else the result."""
        watch = self.vehicle_watch
        w0 = None
        try:
            w0 = watch() if watch else None
        except Exception:
            w0 = None
        if w0 is None:
            _type(COMMAND)
            return None
        n, _at, sig0 = w0
        for k, ch in enumerate(COMMAND):
            _type(ch, gap=0)
            t_end, want = time.time() + self.TYPE_FRAME_WAIT, n + self.TYPE_FRAMES
            cur = None
            while time.time() < t_end:
                try:
                    cur = watch()
                except Exception:
                    cur = None
                if cur is None or cur[0] >= want:
                    break
                time.sleep(0.01)
            if cur is None or cur[0] < want:
                # telemetry stopped (or you got out): can't check the rest, so the rest isn't typed
                self.auto_paused = {"at": time.time(), "why": "telemetry stopped while typing"}
                return self._event(f"{reason}: stopped after “{COMMAND[:k + 1]}”, the game's telemetry stopped so Quantum "
                                   f"couldn't check the letters were going into chat. Nothing more was typed")
            n, sig = cur[0], cur[2]
            if sig != sig0:
                changed = self._sig_diff(sig0, sig)
                undo = ""
                if ch.isalpha():
                    _type(ch, gap=0)                  # the same key again flips that switch back
                    undo = f" Pressed {ch.upper()} again to switch it back."
                self.chat_open = False
                self.auto_paused = {"at": time.time(), "why": f"typing changed {changed}: chat wasn't open"}
                self._await = None
                return self._event(f"{reason}: STOPPED after “{COMMAND[:k + 1]}”: your ship's {changed} changed, so the "
                                   f"letters were going to key bindings, not chat (chat hidden, or out of step).{undo} "
                                   f"Automatic sends are paused: check chat in game, then press Reset in Settings")
        return None

    @staticmethod
    def _sig_diff(a, b):
        try:
            from game.telemetry import Telemetry
            keys = list(getattr(Telemetry, "TYPING_KEYS", ()))
        except Exception:
            keys = []
        names = []
        for i, (x, y) in enumerate(zip(a, b)):
            if x != y:
                if i < len(keys):
                    names.append(keys[i])
                elif isinstance(x, tuple):
                    names.append(f"{str(x[0]).replace('_', ' ')} power")
        return ", ".join(names) or "switches"

    # ------------------------------------------------------------ did the typing work?
    def reading_seen(self, t=None):
        """A /showlocation reading came in (the app calls this): whatever Quantum typed last worked, and so did
        the one you typed yourself, so the states it checks are right. Automatic sends go again."""
        self._await = None
        if self.auto_paused:
            self.auto_paused = None
            self._event("a /showlocation reading came in: automatic sends are back on")

    def _check_reading(self):
        """A typed /showlocation that brought no reading back in READING_WAIT_S: something Quantum checks was out
        of step (most likely chat hidden or the console open), and the letters went to key bindings instead."""
        a = self._await
        if not a or time.time() - a["at"] < self.READING_WAIT_S:
            return
        self._await = None
        why = (f"{a['reason']}: no reading came back {self.READING_WAIT_S} s after typing /showlocation. Chat, the "
               f"console or the camera view may be out of step with the game")
        if a.get("auto"):
            self.auto_paused = {"at": time.time(), "why": why}
            self._event(why + ": automatic sends paused until you press Reset in Settings or a /showlocation works")
        else:
            self._event(why)

    def reset_state(self, which="all"):
        """Settings > Hotkeys > Reset: put what Quantum thinks back to the game's defaults: Caps Lock off, chat
        showing (and closed, console closed), first-person. Caps Lock is the real key, so it's switched off on the
        keyboard if it's on. Automatic sends that were paused go again. -> short result"""
        done = []
        if which in ("caps", "all") and AVAILABLE and caps_lock_on():
            try:
                _vk_tap(VK_CAPITAL, 0x3A, hold=0.03)
                done.append("Caps Lock switched off")
            except Exception as e:
                done.append(f"couldn't switch Caps Lock off ({e})")
        if which in ("chat", "all"):
            self.chat_hidden = self.chat_open = self.console_open = False
            done.append("chat: showing")
        if which in ("camera", "all"):
            self._cam_pos = {"seat": 0, "foot": 0}
            self._cam_unsure, self._cam_since_seen = {}, {}
            self._set_third_person(False)
            done.append("camera: first-person")
        self.auto_paused, self._await = None, None
        self._event("reset: " + ", ".join(done or ["nothing to change"]))
        return ", ".join(done)

    def respawned(self):
        """You (re)spawned (telemetry): the game starts you in first-person with no chat box or console open."""
        self._cam_pos = {"seat": 0, "foot": 0}
        self._cam_unsure, self._cam_since_seen = {}, {}
        self._set_third_person(False)
        self.chat_open = self.console_open = False
        if self._is_death(self._pending):
            # the death's /showlocation never got through and you've respawned: typed now it would read where you
            # respawned, not where you died
            self._pending = None
            self._event("auto: downed or killed: dropped, you respawned before chat could be seen")

    def send_after(self, delay):
        """For testing: gives you time to click back into the game."""
        threading.Thread(target=lambda: (time.sleep(delay), self.send("test")), daemon=True).start()

    # ------------------------------------------------------------ hotkey thread
    def _hotkey_loop(self):
        """Watch both keys' physical state. Star Citizen reads the keyboard through raw input with system
        hotkeys switched off while it has focus, so RegisterHotKey never fires in game; polling the key
        state (as game overlays do) works whether or not the game is focused."""
        keys = {k: act for k, act in ((self.hotkey, "overlay"), (self.loc_hotkey, "showlocation"),
                                      (self.shot_hotkey, "screenshot")) if k}
        if self.chat_key and self.loc_hotkey:
            keys[self.chat_key] = "chat"
        if self.afk_hotkey and self.afk_hotkey not in keys:
            keys[self.afk_hotkey] = "afk"
        stop = self._hk_stop
        label = {"overlay": "show/hide Quantum", "showlocation": "/showlocation", "screenshot": "terminal screenshot",
                 "chat": "game chat show/hide (watched)", "afk": "anti-AFK on/off"}
        self._event(" · ".join(f"{k}: {label[a]}" for k, a in keys.items()) + " ready (works in game)")
        state = {k: [False, 0.0] for k in keys}
        game_check = 0.0
        while not stop.wait(0.015):
            if "chat" in keys.values() and time.time() - game_check > 2:
                game_check = time.time()
                if self.chat_hidden and not game_window_open():
                    self.chat_hidden = False          # the game closed: chat shows again next launch
            for key, act in keys.items():
                down = bool(user32.GetAsyncKeyState(FKEYS[key]) & 0x8000)
                was, last = state[key]
                if down and not was and time.time() - last > 0.3:      # one press = one action
                    state[key][1] = time.time()
                    if act == "chat":
                        if game_in_focus():           # only presses the game saw toggle its chat
                            self.chat_hidden = not self.chat_hidden
                            self._event(f"{key}: chat {'hidden' if self.chat_hidden else 'showing'} in game")
                    elif act == "overlay" and self.on_overlay:
                        try:
                            self._event(f"{key}: Quantum {self.on_overlay()}")
                        except Exception as e:
                            self._event(f"{key}: couldn't toggle the overlay ({e})")
                    elif act == "screenshot" and self.on_shot:
                        def shoot(key=key):
                            try:
                                self._event(f"{key}: {self.on_shot()}")
                            except Exception as e:
                                self._event(f"{key}: screenshot failed ({e})")
                        threading.Thread(target=shoot, daemon=True).start()
                    elif act == "afk":
                        self.set_afk(not self.afk_on)
                    elif act == "showlocation":
                        self._event(f"{key} pressed")
                        threading.Thread(target=self.send, args=(key,), daemon=True).start()
                state[key][0] = down

    def _stop_hotkey(self):
        if self._hk_thread:
            self._hk_stop.set()
            self._hk_thread.join(timeout=1)
        self._hk_thread = None

    # ------------------------------------------------------------ timer thread
    def _timer_loop(self):
        """Automatic /showlocation, only during quantum travel. The app decides what counts (see
        Api._qt_policy): never while landed, taking off or near a surface; a slow check while a jump is
        plotted; the chosen interval once readings show quantum speed."""
        while not self._stop.wait(1):
            if not self.interval or not self.qt_policy:
                continue
            pol = self.qt_policy(self.interval) or {}
            if self.on_arrival and pol.get("arrived") and pol["arrived"] != self._arrival_sent:
                self._arrival_sent = pol["arrived"]
                self.request_auto("quantum arrival")
                continue
            if not pol.get("send"):
                self.last_result = f"timer: {pol.get('reason', 'waiting for quantum travel')}"
                continue
            every = pol.get("interval") or self.interval
            if self.last_sent is None or time.time() - self.last_sent >= every:
                if not self._pending:
                    self.last_sent = time.time()      # (not re-queued every second while it waits)
                    self.request_auto(f"quantum travel ({pol.get('reason', '')})")
