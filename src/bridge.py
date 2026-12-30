"""Runs one CLI in a pseudo-terminal that is a few lines shorter than the real one, and keeps the LimitRelay panel in
those lines. Ctrl+] opens its menu. macOS and Linux only; started by src/run.js. Standard library only."""
import fcntl
import importlib.util
import json
import os
import pty
import re
import select
import signal
import struct
import subprocess
import sys
import termios
import threading
import time
import tty

PREFIXES = (b"\x1d", b"\x1b[93;5u", b"\x1b[27;5;93~")  # Ctrl+], plain and in the two extended keyboard modes
REGION_RESET = re.compile(rb"\x1b\[(?:0?;0?)?r")
FIGURES = re.compile(r"(claude.*|rows|antigravity|copilot|accounts|profiles|desk)\.json$")
UNFINISHED = re.compile(rb"\x1b(?:\[[0-9;?<>=:]*)?$")
TTY_RESET = (b"\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1006l\x1b[?1015l\x1b[?2004l\x1b[?1049l"
             b"\x1b[>4;0m\x1b[<u\x1b[?25h\x1b[0m")

# What can arrive from a keyboard: answers of the terminal itself, keys, and plain text
TOKEN = re.compile(r"\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[P_^][^\x1b]*\x1b\\|\x1b\[M[\s\S]{3}|\x1b\[[<=>?]?[0-9;:]*[ -/]*[@-~]|\x1bO.|\x1b[\s\S]|[\s\S]")
KEY = re.compile(r"\x1b\[(\d+)(?::(\d*))?(?::\d*)?(?:;(\d*)(?::(\d))?)?(?:;[\d:]*)?u$")
OURS = re.compile(r"^\w{0,3}(/(?:lmr|limitrelay)(?:\s.*)?)$")  # a "1" before it answered a question, and is not in the box
MODE = re.compile(rb"\x1b\[\?([\d;]+)([hl])")
# "\x1b[1;1R" is not F3 here: it is also how a terminal answers where its cursor is
# F2 speaks, F3 reads the last answer aloud, F4 adds pictures, F6 opens the chat in a window: every way terminals write the keys
DIRECT = {k: what for what, keys in ((("listen", "--toggle"), (b"\x1bOR", b"\x1b[13~")), (("speak", "--toggle"), (b"\x1bOQ", b"\x1b[12~", b"\x1b[Q", b"\x1b[1;1Q")),
                                     (("picture", "--toggle"), (b"\x1bOS", b"\x1b[14~", b"\x1b[S", b"\x1b[1;1S")), (("chat",), (b"\x1b[17~", b"\x1b[17;1~"))) for k in keys}
PASTE = (b"\x16", b"\x1b[118;5u", b"\x1b[200~\x1b[201~")  # Ctrl+V, in both ways of saying it, and a paste without text
def sheet(data):  # words with tabs in them, as copied from a table: src/desk.js looks whether it was one
    return data.startswith(b"\x1b[200~") and data.endswith(b"\x1b[201~") and b"\t" in data and len(data) < 6000
INPUT_MODES = (1, 1000, 1002, 1003, 1004, 1006, 1015, 2004, 2031)
ALTERNATE = (47, 1047, 1049)
MESSAGE = b"\0say\n"  # before a whole message from the phone; anything else there is typed as it is


class Typed:
    """The line being typed in the chat box, as far as it can be known: None after a key that may change it unseen."""

    def __init__(self):
        self.text, self.paste = "", False

    def feed(self, data):
        """Where in data Enter was pressed on a "/lmr ..." line, and that line. None when there is no such thing."""
        for m in TOKEN.finditer(data):
            t = m.group()
            key = KEY.match(t) if t[0] == "\x1b" else None
            if key:
                code, shifted, mods, event = int(key.group(1)), key.group(2), key.group(3) or "1", key.group(4)
                if event == "3" or 57344 <= code <= 63743:  # let go of a key, or a key such as Shift alone
                    continue
                if mods == "5" and code in (99, 117):
                    t = "\x03"
                elif code in (13, 127) and mods == "1":
                    t = chr(code)
                elif mods in ("1", "2") and code >= 32 and code != 127:
                    t = chr(int(shifted or code)) if mods == "2" else chr(code)
            if t == "\x1b[200~" or t == "\x1b[201~":
                self.paste = t == "\x1b[200~"
            elif t in "\r\n" and self.paste:
                self.text = None
            elif t == "\r":
                hit, self.text = OURS.match(self.text or ""), ""
                if hit:
                    return m.start(), hit.group(1)
            elif t in ("\x03", "\x15"):  # both empty the box
                self.text = ""
            elif t in ("\x7f", "\x08"):
                self.text = self.text and self.text[:-1]
            elif t[0] == "\x1b":
                if t == "\x1b" and not self.text:  # stops the AI
                    continue
                if len(t) > 2 and (t[1] in "]P_^" or t[1] == "[" and (t[-1] in "cRnytIOMm" or t[2] in "?<M" or t[-2:-1] == "3" and ":" in t)):
                    continue  # an answer of the terminal, the mouse, or a key let go
                self.text = None
            elif t < " ":
                self.text = None
            elif self.text is not None:
                self.text += t
        return None


DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def clock_lines(spec, at):
    """The time as the lines to draw: one, or three lines of large digits with the rest beside them."""
    t = time.localtime(at)
    hour = t.tm_hour if spec["h24"] else t.tm_hour % 12 or 12
    said = "%2d:%02d:%02d" % (hour, t.tm_min, t.tm_sec)
    part = ".%02d" % int(at % 1 * 100)
    half = "" if spec["h24"] else "AM" if t.tm_hour < 12 else "PM"
    if spec["kind"] == "small":
        return ["\x1b[1;36m%s\x1b[22;35m%s\x1b[2;39m%s" % (said, part, half and " " + half)]
    beside = (half or "   ", DAYS[t.tm_wday], "%d %s" % (t.tm_mday, MONTHS[t.tm_mon - 1]))
    lines = []
    for i in range(3):
        cells = [spec["glyphs"][c][i] for c in said]
        lines.append("\x1b[1;36m%s \x1b[35m%s\x1b[0m  %s" % (" ".join(cells[:6]), " ".join(cells[6:]),
                     "\x1b[1m%s\x1b[22;35m%s " % (beside[0], part) if i == 0 else "\x1b[2m%-6s" % beside[i]))
    return lines


def main():
    opts, cmd = json.loads(sys.argv[1]), sys.argv[2:]
    bar = {"lines": [], "keys": []}
    state = {"overlay": False, "dirty": True, "resized": False, "stop": False, "away": False, "gone": False, "again": False, "armed": 0.0, "fetch": threading.Event(), "ticked": 0.0, "clock": []}

    hosted = os.environ.pop("LIMITRELAY_HOSTED", "")  # the chat is in the LimitRelay window alone, which says how large it is

    last = {"size": (36, 110)}

    def size():
        if hosted:
            try:
                with open(opts["request"] + ".size") as fh:
                    cols, lines = map(int, fh.read().split())
                return max(5, min(300, lines)), max(20, min(500, cols))
            except (OSError, ValueError):
                pass
        try:
            s = os.get_terminal_size(1)
            last["size"] = s.lines, s.columns
        except OSError:  # it was closed this very moment: the loop below sees it too, and must live to do so
            state["gone" if opts.get("keep") and not state["away"] else "stop"] = True
        return last["size"]

    def layout():
        lines, cols = size()
        want = opts["rows"]  # the full panel only where the CLI still has 18 lines; else the two-line one
        keep = want if lines >= want + 18 else (min(want, 2) if lines >= 10 else 0)
        return lines, cols, lines - keep, keep

    lent_size = {"want": None}  # columns and rows of the LimitRelay window, while its Terminal tab is open

    def inner():
        """Rows and columns for the CLI: those of this terminal, or fewer while the window shows it."""
        _, cols, height, _ = layout()
        want = lent_size["want"]
        return (min(height, want[1]), min(cols, want[0])) if want and not hosted else (height, cols)

    def set_size(fd, rows, cols):
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    # What is shown goes through a line of its own: a terminal that hangs must not hold up the AI. What it cannot take is
    # left out, and the screen is painted again when it is back.
    way = {"line": [], "since": 0.0, "slow": False, "thread": None, "free": threading.Condition()}

    def out(data):
        if not way["thread"]:
            while data:
                data = data[os.write(1, data):]
            return
        with way["free"]:
            if way["since"] and time.time() - way["since"] > 3 and sum(map(len, way["line"])) > 20000:
                way["slow"] = True
                way["line"].clear()
            if not way["slow"]:
                way["line"].append(data)
                way["free"].notify_all()

    def shows():
        while True:
            with way["free"]:
                while not way["line"]:
                    way["since"] = 0.0
                    way["free"].notify_all()
                    way["free"].wait()
                data = b"".join(way["line"])
                way["line"].clear()
                way["since"] = time.time()
            while data:
                way["since"] = time.time()
                try:
                    data = data[os.write(1, data[:4096]):]
                except OSError:  # the terminal is gone
                    if state["away"]:
                        time.sleep(0.05)
                    elif opts.get("keep"):
                        state["gone"] = True
                        while not state["away"]:
                            time.sleep(0.02)
                    else:
                        state["stop"] = True
                    data = b""
                if way["slow"]:
                    way["slow"], data = False, b""
                    state["again"] = True

    def shown(most=2.0):
        """Waits until everything is on the screen."""
        if way["thread"]:
            with way["free"]:
                way["free"].wait_for(lambda: not way["since"] and not way["line"], most)

    def detach():
        """The terminal was closed, or it fell over: the AI goes on without it, in the middle of its work, and is seen in the LimitRelay window and on the phone."""
        nonlocal hosted
        if state["away"]:
            return
        state["away"] = True
        spec = importlib.util.spec_from_file_location("host", os.path.join(os.path.dirname(os.path.abspath(__file__)), "host.py"))
        host = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(host)
        rows, wide = last["size"]
        here, there = os.openpty()  # a terminal that nobody sees, in place of the one that is gone
        set_size(here, max(12, rows), max(40, wide))
        tty.setraw(there)
        for fd in (0, 1, 2):
            os.dup2(there, fd)
        if there > 2:
            os.close(there)

        def answers():
            rest = b""
            while True:
                try:
                    data = rest + os.read(here, 65536)
                except OSError:
                    return
                if data == rest:
                    return
                for m in host.ASKED.finditer(data):
                    os.write(here, host.answer(m.group()))
                cut = host.OPEN.search(data[-32:])
                rest = cut.group() if cut else b""

        threading.Thread(target=answers, daemon=True).start()
        try:
            os.setsid()
        except OSError:
            pass
        with way["free"]:
            way["line"].clear()
        way["slow"], hosted, opts["rows"] = False, "away", 0
        lent_size["want"] = None
        state.update(resized=True, overlay=False, armed=0.0)
        try:
            with open(opts["request"] + ".away", "w") as fh:  # for src/run.js
                fh.write("%d %d" % (max(40, wide), max(12, rows)))
        except OSError:
            pass

    def hung(*_):
        state["gone" if opts.get("keep") else "stop"] = True

    # a first message for a CLI that takes none when it starts: typed once its message box is there
    first, box = os.environ.pop("LIMITRELAY_SAY", ""), os.environ.pop("LIMITRELAY_READY", "").encode()

    lines, cols, height, keep = layout()
    if keep:
        out(b"\n" * keep + b"\x1b[%dA\x1b7\x1b[1;%dr\x1b8" % (keep, height))

    pid, master = pty.fork()
    if pid == 0:
        set_size(0, height, cols)
        try:
            os.execvp(cmd[0], cmd)
        except OSError as ex:
            os.write(2, f"LimitRelay could not start {cmd[0]}: {ex}\n".encode())
            os._exit(127)

    way["thread"] = threading.Thread(target=shows, daemon=True)
    way["thread"].start()

    def figures():
        try:
            return sorted((f.name, f.stat().st_mtime_ns) for f in os.scandir(opts.get("dir", "")) if FIGURES.match(f.name))
        except OSError:
            return None

    def fetch():
        while not state["stop"]:
            seen = figures()
            try:
                r = subprocess.run(opts["bar"] + [f"--cols={size()[1]}", f"--height={layout()[3]}"], capture_output=True, timeout=90,
                                   stdin=subprocess.DEVNULL)
                bar.update({"clock": None, **json.loads(r.stdout)})
                state["dirty"] = True
            except (OSError, ValueError, subprocess.TimeoutExpired):
                pass
            # sooner when a reading is stored anywhere, or a limit starts again
            until, turn = time.time() + 3, bar.get("turn")
            while time.time() < until and figures() == seen and not (turn and time.time() > turn) and not state["fetch"].is_set():
                state["fetch"].wait(0.2)
            state["fetch"].clear()

    def draw():
        lines, cols, height, keep = layout()
        buf = b"\x1b7"
        if keep:
            buf += b"\x1b[1;%dr" % height
            shown = (bar["lines"] + [""] * keep)[:keep]
            if state["armed"]:
                shown[-1] = menu(cols)
            for i, line in enumerate(shown):
                buf += b"\x1b[%d;1H\x1b[0m\x1b[2K%s\x1b[0m" % (height + 1 + i, line.encode())
        elif state["armed"]:
            buf += b"\x1b[%d;1H\x1b[0m\x1b[2K%s\x1b[0m" % (lines, menu(cols).encode())
        state["clock"] = []
        out(buf + b"\x1b8")
        tick()

    def tick():
        """Writes only the lines of the clock that changed."""
        spec, (_, cols, height, keep) = bar.get("clock"), layout()
        # lines made for another size of window: the clock waits for the next ones
        if not spec or not keep or spec["cols"] != cols or spec["rows"] != keep:
            return
        lines, was = clock_lines(spec, time.time()), state["clock"]
        buf = b"".join(b"\x1b[%d;%dH\x1b[0m%s\x1b[0m" % (height + 1 + spec["line"] + i, spec["col"], line.encode())
                       for i, line in enumerate(lines) if i >= len(was) or was[i] != line)
        state["clock"] = lines
        if buf:  # shown in one go where the terminal can, so that the cursor does not flicker
            out(b"\x1b[?2026h\x1b7" + buf + b"\x1b8\x1b[?2026l")

    def menu(cols):
        items = [f"{k['key']} {k['label']}" for k in bar["keys"]] or ["nothing to switch to yet"]
        return "\x1b[7m" + (" LimitRelay: " + " · ".join(items) + " · any other key cancels ")[:max(cols - 1, 20)]

    def disarm():
        state["armed"] = 0.0
        state["dirty"] = True
        if not layout()[3]:  # the menu covered a line of the CLI
            repaint()

    def repaint():  # a size change makes the CLI paint its screen again
        height, cols = inner()
        set_size(master, height - 1, cols)
        os.kill(pid, signal.SIGWINCH)
        time.sleep(0.05)
        set_size(master, height, cols)
        state["dirty"] = True

    def details(which):
        _, _, height, _ = layout()
        lines = bar.get(which, [])
        buf = b"\x1b7"
        for i in range(height):
            buf += b"\x1b[%d;1H\x1b[0m\x1b[2K %s" % (i + 1, (lines[i] if i < len(lines) else "").encode())
        out(buf + b"\x1b[%d;1H\x1b[7m press any key to go back \x1b[0m\x1b8" % height)

    # The whole screen, lent to a LimitRelay command. The CLI goes on meanwhile; what it writes is shown afterwards.
    lent = {"process": None, "held": [], "modes": {}, "other": b"", "alternate": False}

    def show(data):
        for m in MODE.finditer(data):
            for n in m.group(1).split(b";"):
                if n:
                    lent["modes"][int(n)] = m.group(2) == b"h"
        for m in re.finditer(rb"\x1b\[>4;?(\d*)m", data):
            lent["other"] = m.group(1)
        if lent["process"]:
            lent["held"].append(data)
        else:
            out(data)

    def lend(line):
        modes = lent["modes"]
        lent["alternate"] = any(modes.get(n) for n in ALTERNATE)
        out((b"" if lent["alternate"] else b"\x1b[?1049h") + b"".join(b"\x1b[?%dl" % n for n in INPUT_MODES if modes.get(n))
            + b"\x1b[r\x1b[?7h\x1b[?25h\x1b[>4;0m\x1b[>0u\x1b[0m\x1b[2J\x1b[H")
        shown()
        termios.tcsetattr(0, termios.TCSAFLUSH, old)
        try:
            lent["process"] = subprocess.Popen(opts["inside"], env={**os.environ, "LIMITRELAY_LINE": line})
        except (OSError, KeyError):
            back()

    def back():
        lent["process"] = None
        modes, held = lent["modes"], b"".join(lent["held"])
        lent["held"] = []
        shown()
        tty.setraw(0, termios.TCSAFLUSH)
        out(b"\x1b[<u\x1b[0m" + (b"\x1b[2J" if lent["alternate"] else b"\x1b[?1049l")
            + b"".join(b"\x1b[?%dh" % n for n in INPUT_MODES if modes.get(n))
            + (b"\x1b[>4;%sm" % lent["other"] if lent["other"] not in (b"", b"0") else b"")
            + (b"\x1b[?7l" if modes.get(7) is False else b"") + (b"\x1b[?25l" if modes.get(25) is False else b""))
        state.update(resized=True)
        if lent["alternate"]:
            repaint()
        else:
            _, _, height, keep = layout()
            out((b"\x1b7\x1b[1;%dr\x1b8" % height if keep else b"\x1b7\x1b[r\x1b8") + held)

    def stop(*_):
        state["stop"] = True

    # Remote control and alerts, only while one is on: what the CLI writes is kept in a file that the owner alone can read, and what
    # was typed on the phone comes in another. src/remote.js is at the other end.
    far = {"file": None, "size": 0, "looked": 0.0, "quick": 0.0}  # quick: until when keys from elsewhere are looked for more often
    said, typed, told, switch = opts["request"] + ".out", opts["request"] + ".keys", opts["request"] + ".said", os.path.join(opts.get("dir", ""), "remote.on")
    alerts = os.path.join(opts.get("dir", ""), "alerts.on")

    def forget():
        if far["file"]:
            far["file"].close()
            far["file"] = None
        for name in (said, typed, told) + ((opts["request"] + ".put",) if state["stop"] else ()):
            try:
                os.unlink(name)
            except OSError:
                pass

    def record():  # from the start, on an empty screen: the CLI is asked to paint itself again
        forget()
        height, cols = inner()
        try:
            far["file"] = os.fdopen(os.open(said, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb", 0)
            far["file"].write(b"%d %d say fit %d\n" % (cols, height, time.time_ns()))  # "say": whole messages are understood here; the time tells one file from the next
            far["size"] = 0
            repaint()
        except OSError:
            far["file"] = None

    # A whole message from the phone. What is half written in the box here is taken out first and put back afterwards;
    # keys pressed here wait for that long.
    job = {}

    def answer(word):
        try:
            with open(told + ".new", "w", encoding="utf-8") as fh:
                fh.write(word)
            os.replace(told + ".new", told)
        except OSError:
            pass

    def pasted(text):
        return b"\x1b[200~" + text + b"\x1b[201~"

    def deliver():
        """The next part of a message, when it is time for it: (what to type, how many letters to take out)."""
        since, step = time.time() - job["at"], job["step"]
        if since < (0, 0.1, 1.5 if b"\x1b[200~" in job["text"] else 0.25, 0.4)[step]:  # a picture takes a moment to be read
            return b"", 0
        job.update(step=step + 1, at=time.time())
        if step == 0:
            return b"", len(job["draft"].decode())
        if step == 1:
            return job["text"], 0
        if step == 2:
            return b"\r", 0
        draft = job["draft"]
        job.clear()
        answer("ok")
        return pasted(draft) if draft and lent["modes"].get(2004) else draft, 0

    def remote():
        """Looked at a few times a second. What was typed on the phone, if anything."""
        far["looked"] = time.time()
        if hosted:
            try:
                sized = os.stat(opts["request"] + ".size").st_mtime_ns
                if sized != far.get("sized"):
                    far["sized"] = sized
                    state["resized"] = True
            except OSError:
                pass
        else:
            want = None
            try:
                if time.time() - os.path.getmtime(opts["request"] + ".size") < 5:  # the window keeps it fresh while it looks
                    with open(opts["request"] + ".size") as fh:
                        c, r = map(int, fh.read().split())
                    want = (max(40, c), max(10, r))
            except (OSError, ValueError):
                pass
            if want != lent_size["want"]:
                lent_size["want"] = want
                if not lent["process"]:
                    out(b"\x1b7\x1b[H" + b"\x1b[2K\x1b[1B" * layout()[2] + b"\x1b8")  # what was written for the other size
                state["resized"] = True
        wanted = False
        for name in (switch, alerts):  # kept fresh by the server and src/attention.js, so that nothing is recorded after a crash
            try:
                wanted = wanted or time.time() - os.path.getmtime(name) < 30
            except OSError:
                pass
        if wanted != bool(far["file"]):
            record() if not far["file"] else forget()
        elif far["file"] and far["size"] > 2000000:
            record()
        if not far["file"] or job:
            return b""
        try:
            with open(typed, "rb") as fh:
                data = fh.read(65536)
            os.unlink(typed)
            if not data.startswith(MESSAGE):
                far["quick"] = time.time() + 20
                line.feed(data.decode("utf-8", "replace"))
                return data
            text, draft = data[len(MESSAGE):], line.text
            # only what is surely in the box can be taken out and put back; a command may open a menu that would get it
            if draft is None or len(draft) > 500 or (draft and text.startswith(b"/")):
                answer("draft")
            else:
                job.update(text=text, draft=draft.encode(), step=0, at=0.0)
            return b""
        except OSError:
            return b""

    def put():
        """Speech or a picture asked for at this computer (src/desk.js): into the box, for you to send."""
        try:
            with open(opts["request"] + ".put", "rb") as fh:
                data = fh.read(65536)
            os.unlink(opts["request"] + ".put")
        except OSError:
            return b""
        line.feed(data.decode("utf-8", "replace"))
        if b"pictures" in data:  # the AI shows it as something else, so its length is not known
            line.text = None
        return data if lent["modes"].get(2004) else data.replace(b"\x1b[200~", b"").replace(b"\x1b[201~", b"")

    signal.signal(signal.SIGWINCH, lambda *_: state.update(resized=True))
    signal.signal(signal.SIGINT, lambda *_: None)  # only while the screen is lent: it is for the command there
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGHUP, hung)

    old = termios.tcgetattr(0)
    tty.setraw(0)
    threading.Thread(target=fetch, daemon=True).start()
    carry, pending, last_output, killed_at, status = b"", b"", 0.0, 0.0, None
    parent = os.getppid()
    line, erase, erased, tail = Typed(), 0, 0.0, b""
    try:
        while True:
            if os.getppid() != parent:  # LimitRelay itself was killed
                state["stop"] = True
            if state["gone"] and not state["away"]:
                if lent["process"]:
                    lent["process"].terminate()
                    lent["process"].wait()
                    lent.update(process=None, held=[])
                    job.clear()
                detach()
                continue
            if state["again"] and not lent["process"]:
                state["again"] = False
                repaint()
            if state["stop"] and not killed_at:
                killed_at = time.time()
                os.kill(pid, signal.SIGHUP)
            if lent["process"] and (state["stop"] or lent["process"].poll() is not None):
                if lent["process"].poll() is None:
                    lent["process"].terminate()
                back()
            if killed_at and time.time() - killed_at > 4:
                os.kill(pid, signal.SIGKILL)
            if time.time() - far["looked"] > (0.015 if time.time() < far["quick"] else 0.15) and not state["stop"]:
                pending += remote()
                if not (lent["process"] or job or erase or pending or first or state["overlay"]):
                    pending += put()
            if erase and not pending and time.time() - erased > 0.008:  # one by one: some CLIs take several at once for one key
                pending, erase, erased = b"\x7f", erase - 1, time.time()
            if job and not pending and not erase and not first and not state["stop"]:
                pending, erase = deliver()
            if state["resized"] and not lent["process"]:
                state.update(resized=False, dirty=True)
                lines, cols, height, keep = layout()
                out(b"\x1b7\x1b[1;%dr\x1b8" % height if keep else b"\x1b7\x1b[r\x1b8")
                set_size(master, *inner())
                state["fetch"].set()
                if far["file"]:
                    record()
            try:
                ready, writable, _ = select.select([master] if state["stop"] else [0, master][bool(lent["process"] or job):],
                                                   [master] if pending else [], [], 0.01 if erase or job else 0.02 if time.time() < far["quick"] else 0.05)
            except InterruptedError:
                continue
            if writable:
                pending = pending[os.write(master, pending[:1024]):]
            if 0 in ready:
                try:
                    data = os.read(0, 65536)
                except OSError:
                    data = b""
                if not data:
                    state["gone" if opts.get("keep") and not state["away"] else "stop"] = True
                elif state["overlay"]:  # any key goes back
                    state["overlay"] = False
                    out(b"\x1b[2J")
                    repaint()
                elif state["armed"]:
                    if data in PREFIXES:
                        pending += b"\x1d"
                    else:
                        u = re.match(rb"\x1b\[(\d+)(?:;1)?u", data)
                        key = chr(int(u.group(1))) if u else data[:1].decode("latin1")
                        hit = next((k for k in bar["keys"] if k["key"] == key), None)
                        if hit and hit["key"] == "l":
                            disarm()
                            lend("")
                            continue
                        if key == "h" and opts.get("inside"):
                            disarm()
                            lend("/lmr keys")
                            continue
                        if key == "o" and opts.get("inside"):
                            disarm()
                            lend("/lmr model")
                            continue
                        if hit and hit["key"] in ("v", "p", "s", "f", "w"):
                            disarm()
                            try:
                                subprocess.Popen(opts["desk"] + {"v": ["speak", "--toggle"], "p": ["picture", "--toggle"], "s": ["listen", "--toggle"], "f": ["refresh", "--now"], "w": ["chat"]}[hit["key"]], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                            except (OSError, KeyError):
                                pass
                            continue
                        if hit and hit["key"] in ("d", "m"):
                            state.update(overlay=True, armed=0.0)
                            details("details" if hit["key"] == "d" else "more")
                            continue
                        if hit:
                            with open(opts["request"], "w", encoding="utf-8") as fh:
                                json.dump(hit["request"], fh)
                    disarm()
                elif data in DIRECT and opts.get("desk"):
                    try:
                        subprocess.Popen(opts["desk"] + list(DIRECT[data]), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    except OSError:
                        pending += data
                elif (data in PASTE or sheet(data)) and opts.get("desk"):  # src/desk.js puts in the pictures that were copied, or gives the key back
                    try:
                        subprocess.Popen(opts["desk"] + ["picture", "--paste=" + data.hex()], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    except OSError:
                        pending += data
                else:
                    at = next((data.find(p) for p in PREFIXES if p in data), -1)
                    ours = line.feed((data if at < 0 else data[:at]).decode("utf-8", "replace"))
                    if ours and opts.get("inside"):
                        pending += data.decode("utf-8", "replace")[:ours[0]].encode()
                        erase = len(ours[1])
                        lend(ours[1])
                    elif at < 0:
                        pending += data
                    else:
                        pending += data[:at]
                        state.update(armed=time.time(), dirty=True)
                        last_output = 0.0
            if master in ready:
                try:
                    data = os.read(master, 65536)
                except OSError:
                    data = b""
                if not data:
                    break
                data, carry = carry + data, b""
                part = UNFINISHED.search(data)
                if part:  # never split an escape sequence: keep its start for the next read
                    data, carry = data[:part.start()], data[part.start():]
                if far["file"]:
                    try:
                        far["size"] += far["file"].write(data)
                    except OSError:
                        forget()
                if layout()[3]:
                    data = REGION_RESET.sub(b"\x1b[1;%dr" % height, data)
                show(data)
                tail = (tail + data)[-8192:] if first else b""
                last_output = time.time()
                state["dirty"] = True
            quiet = time.time() - last_output
            if carry and quiet > 0.2:
                show(carry)
                carry = b""
            if first and quiet > 0.7 and box in tail and not lent["process"]:
                if first != "\r":
                    pending += b"\x1b[200~" + first.encode() + b"\x1b[201~" if lent["modes"].get(2004) else first.replace("\n", " ").encode()
                    first, last_output = "\r", time.time()
                else:
                    pending, first = pending + b"\r", ""
            if lent["process"]:
                continue
            if state["armed"] and time.time() - state["armed"] > 8:
                disarm()
            if state["dirty"] and not state["overlay"] and quiet > 0.04 and not carry:
                state["dirty"] = False
                draw()
            elif not state["overlay"] and quiet > 0.04 and not carry and time.time() - state["ticked"] >= 0.1:
                state["ticked"] = time.time()
                tick()
    finally:
        state["stop"] = True
        if lent["process"]:
            lent["process"].terminate()
            back()
        forget()
        # never wait for a CLI that nobody can see any more: after an error here, or a window that is gone
        for sig, wait in ((0, 0.5), (signal.SIGHUP, 3), (signal.SIGKILL, 2)):
            try:
                if sig:
                    os.kill(pid, sig)
                until = time.time() + wait
                done = 0
                while not done and time.time() < until:
                    done, status = os.waitpid(pid, os.WNOHANG)
                    if not done:
                        time.sleep(0.02)
                if done:
                    break
            except OSError:
                break
        lines, cols, height, keep = layout()
        if killed_at:
            out(TTY_RESET)
        tail = b"\x1b7\x1b[r"
        for i in range(keep):
            tail += b"\x1b[%d;1H\x1b[2K" % (height + 1 + i)
        out(tail + b"\x1b8")
        shown(1.0)
        try:
            termios.tcsetattr(0, termios.TCSANOW if way["since"] else termios.TCSADRAIN, old)  # one that hangs would never have taken it all
        except (OSError, termios.error):
            pass
    code = os.waitstatus_to_exitcode(status) if status is not None and hasattr(os, "waitstatus_to_exitcode") else (status or 0) >> 8
    sys.exit(code if code >= 0 else 128 - code)


if __name__ == "__main__":
    main()
