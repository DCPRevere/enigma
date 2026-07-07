# Demo recording

The animated hero image (`../assets/demo.svg`) is generated from the real CLI,
so it always reflects the actual output. No external services or hosting — it's
a self-contained animated SVG that plays inline in the GitHub README.

## Regenerate

Requires Python 3 (standard library only). From the project root, with the CLI
built (`npm run build`):

```bash
# 1. Capture real animation frames through a PTY
python3 scripts/capture_frames.py "ENIGMA" 2 /tmp/frames.json

# 2. Turn the frames into a single animated SVG
python3 scripts/make_svg.py /tmp/frames.json assets/demo.svg 28
```

- `capture_frames.py <text> <speed> <out.json>` runs `enigma animate <text>` in a
  pseudo-terminal and records each redraw as a frame.
- `make_svg.py <frames.json> <out.svg> <max-frames>` parses the ANSI (24-bit
  colour + bold) into a character grid and emits an SVG whose frames cycle via
  inline `@keyframes` (the one form of CSS animation GitHub keeps). The fullest
  frame is used as the static poster so the image is meaningful even where the
  animation doesn't run.

The output is large uncompressed but compresses to ~25–30 KB gzipped (which is
what GitHub serves), because it is almost entirely repeated text.
