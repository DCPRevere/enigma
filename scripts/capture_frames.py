#!/usr/bin/env python3
"""Capture the enigma animation from a PTY, splitting into discrete frames at
each screen-clear so we can turn them into an animated SVG. Writes raw frames
(with ANSI intact) to a JSON list."""
import os, pty, select, time, re, json, sys

# Repo root = the parent of this script's directory, so the capture works
# from any checkout location.
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TEXT = sys.argv[1] if len(sys.argv) > 1 else "ENIGMA"
SPEED = sys.argv[2] if len(sys.argv) > 2 else "3"
OUT = sys.argv[3] if len(sys.argv) > 3 else "/tmp/frames.json"
CMD = ["node", "dist/cli.js", "animate", TEXT, "--speed", SPEED]

pid, fd = pty.fork()
if pid == 0:
    os.chdir(REPO_ROOT)
    os.environ["COLUMNS"] = "82"
    os.environ["LINES"] = "48"
    os.execvp(CMD[0], CMD)
    os._exit(1)

buf = bytearray()
start = time.time()
while time.time() - start < 40:
    r, _, _ = select.select([fd], [], [], 0.1)
    if r:
        try:
            d = os.read(fd, 65536)
        except OSError:
            break
        if not d:
            break
        buf.extend(d)
try:
    os.close(fd)
except OSError:
    pass

text = buf.decode("utf-8", "replace")
# ink redraws by moving the cursor to home (ESC[H or ESC[1;1H) and often clearing.
# Split on cursor-home sequences; each chunk is a frame's worth of draw ops.
parts = re.split(r"(?=\x1b\[(?:1;1)?H)", text)
frames = [p for p in parts if p.strip()]
# Deduplicate consecutive identical frames (after stripping trailing whitespace).
out = []
for f in frames:
    if not out or out[-1] != f:
        out.append(f)
json.dump(out, open(OUT, "w"))
print(f"captured {len(out)} frames -> {OUT}")
print(f"total bytes: {len(text)}")
