"""Test helper: runs a command in a 40x120 pseudo-terminal and types into it. Steps: [[text to wait for, keys to send]]."""
import fcntl
import json
import os
import pty
import select
import struct
import sys
import termios
import time

steps, cmd = json.loads(sys.argv[1]), sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 120, 0, 0))
    os.execvp(cmd[0], cmd)
seen, mark, end = b"", 0, time.time() + 40
while time.time() < end:
    if steps and steps[0][0].encode() in seen[mark:]:
        time.sleep(0.3)
        keys = steps.pop(0)[1]
        if keys:  # a wait with nothing to type must not skip past what arrived before it
            mark = len(seen)
            os.write(fd, keys.encode())
    if select.select([fd], [], [], 0.1)[0]:
        try:
            data = os.read(fd, 65536)
        except OSError:
            break
        if not data:
            break
        seen += data
else:
    os.kill(pid, 9)
sys.stdout.buffer.write(seen)
_, status = os.waitpid(pid, 0)
sys.exit(1 if steps else os.waitstatus_to_exitcode(status))
