"""A terminal without a window: runs a program for a chat that lives in the LimitRelay window (src/chat.js) alone.

host.py COLUMNS ROWS LOG PROGRAM [ARGUMENT...]. What the program shows is kept by src/bridge.py; here it is only read, and the
few questions that programs ask a terminal are answered. LOG gets its last words, for when it could not start.
"""
import fcntl
import os
import pty
import re
import signal
import struct
import sys
import termios

ASKED = re.compile(rb"\x1b\[(?:0?c|>0?c|5n|6n|\?u)|\x1b\](?:10|11);\?(?:\x07|\x1b\\)")
OPEN = re.compile(rb"\x1b(?:\[[>?]?\d*|\][\d;?]*\x1b?)?$")  # a question that is cut off at the end of what was read


def answer(q):
    if q.startswith(b"\x1b]"):
        ink = b"e8e8/efef/ebeb" if q[2:4] == b"10" else b"0b0b/0f0f/0d0d"
        return b"\x1b]" + q[2:4] + b";rgb:" + ink + b"\x1b\\"
    return {b"n": b"\x1b[0n" if b"5" in q else b"\x1b[2;1R", b"u": b"\x1b[?0u"}.get(q[-1:], b"\x1b[>0;10;1c" if b">" in q else b"\x1b[?62;22c")


def main():
    cols, rows, log, cmd = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4:]
    pid, master = pty.fork()
    if pid == 0:
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        try:
            os.execvp(cmd[0], cmd)
        except OSError as e:
            print(e, flush=True)
            os._exit(127)
    for sig in (signal.SIGTERM, signal.SIGHUP, signal.SIGINT):
        signal.signal(sig, lambda *_: os.kill(pid, signal.SIGHUP))
    tail, rest = b"", b""
    while True:
        try:
            data = os.read(master, 65536)
        except OSError:
            break
        if not data:
            break
        tail = (tail + data)[-4000:]
        data = rest + data
        for m in ASKED.finditer(data):
            os.write(master, answer(m.group()))
        cut = OPEN.search(data[-32:])
        rest = cut.group() if cut else b""
    status = os.waitpid(pid, 0)[1]
    with open(os.open(log, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as fh:
        fh.write(tail)
    sys.exit(os.WEXITSTATUS(status) if os.WIFEXITED(status) else 1)


if __name__ == "__main__":
    main()
