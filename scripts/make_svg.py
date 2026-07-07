#!/usr/bin/env python3
"""Turn captured ANSI terminal frames (JSON list of strings) into a single
self-contained animated SVG. Each frame becomes a <g> that is shown for a slice
of the loop via CSS keyframes toggling visibility. No external assets."""
import json, re, sys, html

FRAMES_PATH = sys.argv[1] if len(sys.argv) > 1 else "/tmp/frames_enigma.json"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/home/ae/src/dcprevere/enigma/assets/demo.svg"
MAX_FRAMES = int(sys.argv[3]) if len(sys.argv) > 3 else 36
FONT_SIZE = 13
CELL_W = 7.8   # monospace advance at 13px
CELL_H = 17.0
PAD = 16
DEFAULT_FG = "#d7d3c8"
BG = "#141310"

ansi_re = re.compile(r"\x1b\[([0-9;?]*)([A-Za-z])")

def parse_frame(frame):
    """Return a list of (row, col, char, color, bold) cells for one frame."""
    fg = DEFAULT_FG
    bold = False
    row = 0
    col = 0
    cells = []
    i = 0
    while i < len(frame):
        m = ansi_re.match(frame, i)
        if m:
            params, cmd = m.group(1), m.group(2)
            if cmd == "m":
                codes = params.split(";") if params else ["0"]
                j = 0
                while j < len(codes):
                    c = codes[j]
                    if c == "0" or c == "":
                        fg = DEFAULT_FG; bold = False
                    elif c == "1":
                        bold = True
                    elif c == "22":
                        bold = False
                    elif c == "39":
                        fg = DEFAULT_FG
                    elif c == "38" and j + 1 < len(codes) and codes[j+1] == "2":
                        r, g, b = codes[j+2], codes[j+3], codes[j+4]
                        fg = f"#{int(r):02x}{int(g):02x}{int(b):02x}"
                        j += 4
                    j += 1
            elif cmd in ("H", "f"):
                # cursor home / position
                if params and ";" in params:
                    r, c = params.split(";")[:2]
                    row = int(r) - 1; col = int(c) - 1
                else:
                    row = 0; col = 0
            # ignore other CSI (J, K clears, etc.)
            i = m.end()
            continue
        ch = frame[i]
        if ch == "\n":
            row += 1; col = 0
        elif ch == "\r":
            col = 0
        elif ch == "\x1b":
            i += 1; continue
        else:
            if ch != " ":
                cells.append((row, col, ch, fg, bold))
            col += 1
        i += 1
    return cells

def main():
    frames = json.load(open(FRAMES_PATH))
    # subsample to MAX_FRAMES, evenly
    if len(frames) > MAX_FRAMES:
        step = len(frames) / MAX_FRAMES
        frames = [frames[int(k * step)] for k in range(MAX_FRAMES)]
    n = len(frames)

    parsed = [parse_frame(f) for f in frames]
    # grid dims
    maxrow = max((c[0] for cells in parsed for c in cells), default=40)
    maxcol = max((c[1] for cells in parsed for c in cells), default=80)
    W = int(PAD * 2 + (maxcol + 1) * CELL_W)
    H = int(PAD * 2 + (maxrow + 1) * CELL_H)

    dur = round(n * 0.16 + 1.0, 2)  # total loop seconds
    pct = 100.0 / n

    out = []
    out.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" '
               f'font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" '
               f'font-size="{FONT_SIZE}px">')
    out.append("<style>")
    # Default: hide all frames but show one rich "poster" frame at rest, so a
    # viewer that doesn't run the CSS animation sees a meaningful still instead
    # of a blank box. The animation overrides this once it runs.
    poster = max(range(n), key=lambda k: len(parsed[k]))  # the fullest frame
    out.append(f".enigma-frame{{opacity:0}}")
    out.append(f".ef{poster}{{opacity:1}}")
    # Build one keyframes rule per frame: visible during its slice.
    for k in range(n):
        lo = k * pct
        hi = (k + 1) * pct
        # tiny epsilons to snap on/off
        out.append(
            f"@keyframes ef{k}{{"
            f"0%,{lo:.3f}%{{opacity:0}}"
            f"{lo+0.001:.3f}%,{hi:.3f}%{{opacity:1}}"
            f"{hi+0.001:.3f}%,100%{{opacity:0}}}}"
        )
        out.append(f".ef{k}{{animation:ef{k} {dur}s steps(1) infinite}}")
    out.append("</style>")
    out.append(f'<rect width="{W}" height="{H}" rx="10" fill="{BG}"/>')

    for k, cells in enumerate(parsed):
        out.append(f'<g class="enigma-frame ef{k}">')
        # group consecutive same-style cells on a row into one <text> for size
        cells_sorted = sorted(cells, key=lambda c: (c[0], c[1]))
        run = []
        def flush():
            if not run:
                return
            r0, c0, _, color, bold = run[0]
            x = PAD + c0 * CELL_W
            y = PAD + r0 * CELL_H + FONT_SIZE
            s = "".join(cc[2] for cc in run)
            weight = ' font-weight="bold"' if bold else ''
            out.append(f'<text x="{x:.0f}" y="{y:.0f}" fill="{color}"'
                       f'{weight}>{html.escape(s)}</text>')
            run.clear()
        prev = None
        for c in cells_sorted:
            if prev is not None and (c[0] == prev[0] and c[1] == prev[1] + 1
                                     and c[3] == prev[3] and c[4] == prev[4]):
                run.append(c)
            else:
                flush(); run.append(c)
            prev = c
        flush()
        out.append("</g>")

    out.append("</svg>")
    svg = "\n".join(out)
    import os
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, "w").write(svg)
    print(f"wrote {OUT}: {len(svg)} bytes, {n} frames, {W}x{H}, loop {dur}s")

if __name__ == "__main__":
    main()
