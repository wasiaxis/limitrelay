"""Runs one CLI in a pseudo-terminal that is a few lines shorter than the real one, and keeps the LimitRelay panel in
those lines. Ctrl+] opens its menu. macOS and Linux only; started by src/run.js. Standard library only."""
import fcntl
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
FIGURES = re.compile(r"(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$")
UNFINISHED = re.compile(rb"\x1b(?:\[[0-9;?<>=:]*)?$")
TTY_RESET = (b"\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1006l\x1b[?1015l\x1b[?2004l\x1b[?1049l"
             b"\x1b[>4;0m\x1b[<u\x1b[?25h\x1b[0m")


def main():
    opts, cmd = json.loads(sys.argv[1]), sys.argv[2:]
    bar = {"lines": [], "keys": []}
    state = {"overlay": False, "dirty": True, "resized": False, "stop": False, "armed": 0.0, "fetch": threading.Event()}

    def size():
        s = os.get_terminal_size(1)
        return s.lines, s.columns

    def layout():
        lines, cols = size()
        want = opts["rows"]  # the full panel only where the CLI still has 18 lines; else the two-line one
        keep = want if lines >= want + 18 else (min(want, 2) if lines >= 10 else 0)
        return lines, cols, lines - keep, keep

    def set_size(fd, rows, cols):
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    def out(data):
        while data:
            data = data[os.write(1, data):]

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
                bar.update(json.loads(r.stdout))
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
        out(buf + b"\x1b8")

    def menu(cols):
        items = [f"{k['key']} {k['label']}" for k in bar["keys"]] or ["nothing to switch to yet"]
        return "\x1b[7m" + (" LimitRelay: " + " · ".join(items) + " · any other key cancels ")[:max(cols - 1, 20)]

    def disarm():
        state["armed"] = 0.0
        state["dirty"] = True
        if not layout()[3]:  # the menu covered a line of the CLI
            repaint()

    def repaint():  # a size change makes the CLI paint its screen again
        _, cols, height, _ = layout()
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

    def stop(*_):
        state["stop"] = True

    signal.signal(signal.SIGWINCH, lambda *_: state.update(resized=True))
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGHUP, stop)

    old = termios.tcgetattr(0)
    tty.setraw(0)
    threading.Thread(target=fetch, daemon=True).start()
    carry, pending, last_output, killed_at, status = b"", b"", 0.0, 0.0, None
    parent = os.getppid()
    try:
        while True:
            if os.getppid() != parent:  # LimitRelay itself was killed
                state["stop"] = True
            if state["stop"] and not killed_at:
                killed_at = time.time()
                os.kill(pid, signal.SIGHUP)
            if killed_at and time.time() - killed_at > 4:
                os.kill(pid, signal.SIGKILL)
            if state["resized"]:
                state.update(resized=False, dirty=True)
                lines, cols, height, keep = layout()
                out(b"\x1b7\x1b[1;%dr\x1b8" % height if keep else b"\x1b7\x1b[r\x1b8")
                set_size(master, height, cols)
                state["fetch"].set()
            try:
                ready, writable, _ = select.select([master] if state["stop"] else [0, master],
                                                   [master] if pending else [], [], 0.05)
            except InterruptedError:
                continue
            if writable:
                pending = pending[os.write(master, pending[:1024]):]
            if 0 in ready:
                data = os.read(0, 65536)
                if not data:
                    state["stop"] = True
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
                        if hit and hit["key"] in ("d", "m"):
                            state.update(overlay=True, armed=0.0)
                            details("details" if hit["key"] == "d" else "more")
                            continue
                        if hit:
                            with open(opts["request"], "w", encoding="utf-8") as fh:
                                json.dump(hit["request"], fh)
                    disarm()
                else:
                    at = next((data.find(p) for p in PREFIXES if p in data), -1)
                    if at < 0:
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
                if layout()[3]:
                    data = REGION_RESET.sub(b"\x1b[1;%dr" % height, data)
                out(data)
                last_output = time.time()
                state["dirty"] = True
            quiet = time.time() - last_output
            if carry and quiet > 0.2:
                out(carry)
                carry = b""
            if state["armed"] and time.time() - state["armed"] > 8:
                disarm()
            if state["dirty"] and not state["overlay"] and quiet > 0.04 and not carry:
                state["dirty"] = False
                draw()
    finally:
        state["stop"] = True
        try:
            _, status = os.waitpid(pid, 0)
        except OSError:
            pass
        lines, cols, height, keep = layout()
        if killed_at:
            out(TTY_RESET)
        tail = b"\x1b7\x1b[r"
        for i in range(keep):
            tail += b"\x1b[%d;1H\x1b[2K" % (height + 1 + i)
        out(tail + b"\x1b8")
        termios.tcsetattr(0, termios.TCSADRAIN, old)
    code = os.waitstatus_to_exitcode(status) if status is not None and hasattr(os, "waitstatus_to_exitcode") else (status or 0) >> 8
    sys.exit(code if code >= 0 else 128 - code)


if __name__ == "__main__":
    main()
