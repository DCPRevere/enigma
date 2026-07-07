/**
 * Shared visual vocabulary for the animated Enigma UI.
 *
 * Pure module — no React. Exports a cohesive colour THEME plus small
 * pure formatting helpers used across the components so that the machine
 * chrome, wiring and lamps read as one coherent, historically-evocative object.
 */

/**
 * The palette. Values are ink-compatible: named ANSI colours or hex strings.
 * Hex is rendered by ink on truecolor terminals and gracefully downsampled
 * elsewhere, so we lean on a warm brass/amber machine with a hot signal glow.
 */
export const THEME = {
  /** Warm brass of the machine casing / chrome frames. */
  brass: '#c8a24a',
  brassDim: '#8a7434',
  /** Amber engraving used for labels and Roman numerals. */
  amber: '#e0a94b',
  /** The hot, bright glow of the wire the signal is on RIGHT NOW. */
  glow: '#ffe680',
  glowHot: '#fff4c2',
  /** Inactive wiring / already-travelled path. */
  wire: '#6b6f76',
  wireDim: '#43474d',
  /** The reflector (Umkehrwalze) — a cooler steel/blue distinct from rotors. */
  reflector: '#7fb2d9',
  reflectorDim: '#3f5a70',
  /** Input side (keyboard press) — a warm red. */
  input: '#e2624a',
  inputDim: '#7a352a',
  /** Output side (lamp lit) — a phosphor green. */
  output: '#66e07a',
  outputDim: '#2f5f38',
  /** Neutral text. */
  text: '#d7d3c8',
  textDim: '#7c7a72',
  /** Backgrounds for lit cells. */
  litBg: '#3a2f0a',
  panelBg: '#141310',
} as const;

export type Theme = typeof THEME;

/** Colour a trace step by the pass it belongs to (forward / reflector / return). */
export type Pass = 'forward' | 'reflector' | 'return' | 'input' | 'output';

/** Classify a TraceStep.stage into a broad "pass" for colouring. */
export function passOfStage(
  stage:
    | 'input'
    | 'plugboard-in'
    | 'rotor-in'
    | 'reflector'
    | 'rotor-out'
    | 'plugboard-out'
    | 'output',
): Pass {
  switch (stage) {
    case 'input':
      return 'input';
    case 'plugboard-in':
    case 'rotor-in':
      return 'forward';
    case 'reflector':
      return 'reflector';
    case 'rotor-out':
    case 'plugboard-out':
      return 'return';
    case 'output':
      return 'output';
  }
}

/** The resting (already-revealed, not-current) colour for a given pass. */
export function passColor(pass: Pass): string {
  switch (pass) {
    case 'input':
      return THEME.inputDim;
    case 'forward':
      return THEME.amber;
    case 'reflector':
      return THEME.reflector;
    case 'return':
      return THEME.brass;
    case 'output':
      return THEME.output;
  }
}

/** Box-drawing glyphs, gathered so components share one alphabet. */
export const BOX = {
  h: '─',
  v: '│',
  tl: '╭',
  tr: '╮',
  bl: '╰',
  br: '╯',
  // double-line variants for heavy chrome
  dh: '═',
  dv: '║',
  dtl: '╔',
  dtr: '╗',
  dbl: '╚',
  dbr: '╝',
  arrow: '─▶',
  up: '▲',
  dot: '•',
} as const;

/**
 * Render a fixed-width, centred label cell string (no colour — colouring is the
 * caller's job via <Text>). Handy for aligning rotor windows and labels into
 * tidy columns.
 */
export function cell(content: string, width: number): string {
  const s = content.slice(0, width);
  const total = width - s.length;
  const left = Math.floor(total / 2);
  const right = total - left;
  return ' '.repeat(left) + s + ' '.repeat(right);
}

/** Pad a Roman-numeral / short label to a fixed width, centred. */
export function labelCell(name: string, width = 5): string {
  return cell(name, width);
}
