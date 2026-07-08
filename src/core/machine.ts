import {
  ETW,
  REFLECTORS,
  ROTORS,
  ReflectorSpec,
  toChar,
  toIndex,
} from './constants.js';
import { Plugboard } from './plugboard.js';
import { Rotor } from './rotor.js';

export interface MachineConfig {
  /** Rotor names left→right as installed, e.g. ['I','II','III']. */
  rotors: string[];
  /** Reflector name, 'B' or 'C'. */
  reflector: string;
  /** Grundstellung: window letters left→right, e.g. 'AAA', or numbers 1–26, e.g. '1 1 1'. */
  positions?: string;
  /** Ringstellung: ring letters left→right, e.g. 'AAA', or numbers 1–26, e.g. '01 14 21'. */
  rings?: string;
  /** Plugboard spec, e.g. 'AB CD EF'. */
  plugboard?: string;
}

/** One labelled hop in the signal's journey through the machine. */
export interface TraceStep {
  /** Component that produced this output. */
  stage:
    | 'input'
    | 'plugboard-in'
    | 'rotor-in'
    | 'reflector'
    | 'rotor-out'
    | 'plugboard-out'
    | 'output';
  /** Human label, e.g. 'Rotor III' or 'Plugboard' or 'UKW-B'. */
  label: string;
  /** Index (0..25) of the wire the signal is on AFTER this stage. */
  contact: number;
  /** Letter form of `contact`. */
  char: string;
}

/**
 * A single scrambling layer (plugboard or a rotor) as it behaved on ONE
 * keypress: its full 26-letter substitution AT that keypress's state, plus the
 * specific wire the signal used going in (forward) and coming back (return).
 *
 * `map` is the EFFECTIVE forward substitution: map[i] is the 0..25 contact that
 * input contact i leaves on, with the rotor's live position and ring already
 * folded in. So for a rotor that has stepped, `map` is the wiring it ACTUALLY
 * applied this keypress — not its window-A identity — which keeps any UI drawn
 * from it truthful. The return pass is the inverse of this same `map`.
 */
export interface TraceLayer {
  kind: 'plugboard' | 'rotor';
  /** Display label, e.g. 'Plugboard' or 'III'. */
  label: string;
  /** For a rotor, the window letter shown during this keypress; else ''. */
  window: string;
  /** Effective forward map: map[inContact] = outContact (0..25), 26 entries. */
  map: number[];
  /** Forward pass: contact entering this layer (right/keyboard side). */
  forwardIn: number;
  /** Forward pass: contact leaving toward the reflector. */
  forwardOut: number;
  /** Return pass: contact entering from the reflector side. */
  returnIn: number;
  /** Return pass: contact leaving toward the keyboard/lamp. */
  returnOut: number;
  /**
   * For the plugboard only: the wired letter pairs, e.g. [['A','B'],['C','D']].
   * Lets a UI draw the crossing wires explicitly. Undefined for rotors.
   */
  pairs?: ReadonlyArray<readonly [string, string]>;
}

/** The complete, ordered signal path for a single keypress. */
export interface Trace {
  input: string;
  output: string;
  steps: TraceStep[];
  /**
   * The scrambling layers in physical order from the keyboard inward:
   * plugboard, then rotors right→left (rightmost first, leftmost/nearest the
   * reflector last). Each carries its effective mapping and the wires used on
   * the forward and return passes. Empty for non-letter inputs.
   */
  layers: TraceLayer[];
  /** Window letters left→right after stepping (the state during encoding). */
  windows: string;
  /** Which rotors advanced on this keypress (left→right booleans). */
  stepped: boolean[];
}

/**
 * A full M3 Enigma. Rotors are stored left→right (index 0 = leftmost, the
 * one nearest the reflector). The signal enters at the rightmost rotor.
 */
export class EnigmaMachine {
  readonly rotors: Rotor[];
  readonly reflector: ReflectorSpec;
  readonly reflectorMap: number[];
  readonly plugboard: Plugboard;

  constructor(config: MachineConfig) {
    if (!config.rotors || config.rotors.length < 1) {
      throw new Error('At least one rotor is required.');
    }
    const positions = normaliseTriple(config.positions, config.rotors.length, 'positions');
    const rings = normaliseTriple(config.rings, config.rotors.length, 'rings');

    this.rotors = config.rotors.map((name, i) => {
      const spec = ROTORS[name.toUpperCase()];
      if (!spec) {
        throw new Error(
          `Unknown rotor "${name}". Choose from ${Object.keys(ROTORS).join(', ')}.`,
        );
      }
      return new Rotor(spec, toIndex(positions[i]), toIndex(rings[i]));
    });

    const dupes = findDuplicates(config.rotors.map((r) => r.toUpperCase()));
    if (dupes.length) {
      throw new Error(`Rotor ${dupes.join(', ')} used more than once.`);
    }

    // No fallback here: the reflector is a required field, and silently
    // defaulting a typo'd/empty value to B would produce a different cipher
    // than the caller asked for. (The CLI layer supplies its own default.)
    const refl = REFLECTORS[(config.reflector ?? '').toUpperCase()];
    if (!refl) {
      throw new Error(
        `Unknown reflector "${config.reflector}". Choose from ${Object.keys(REFLECTORS).join(', ')}.`,
      );
    }
    this.reflector = refl;
    this.reflectorMap = refl.wiring.split('').map(toIndex);
    this.plugboard = Plugboard.parse(config.plugboard);
  }

  /** Window letters left→right, e.g. 'AAA'. */
  get windows(): string {
    return this.rotors.map((r) => r.windowChar).join('');
  }

  /**
   * Advance the rotors before encoding a key, honouring the double-stepping
   * anomaly. Returns booleans (left→right) marking which rotors moved.
   *
   * Rule (3-rotor case; generalises to the rightmost three):
   *   - The rightmost rotor always steps.
   *   - A rotor steps if the rotor to its right is on a turnover position.
   *   - The double step: because the pawl reads the notch, when the middle
   *     rotor is itself on a turnover it steps (carried by the left rotor's
   *     pawl) AND advances the left rotor — so the middle rotor moves on two
   *     consecutive presses.
   */
  private advance(): boolean[] {
    const n = this.rotors.length;
    const stepped = new Array<boolean>(n).fill(false);
    if (n === 1) {
      this.rotors[0].step();
      stepped[0] = true;
      return stepped;
    }

    const right = n - 1;
    const middle = n - 2;

    // Read notch states BEFORE anything moves.
    const rightAtTurn = this.rotors[right].atTurnover;
    const middleAtTurn = this.rotors[middle].atTurnover;

    // Rightmost rotor always steps.
    this.rotors[right].step();
    stepped[right] = true;

    // Middle steps if the right rotor was on its notch, OR (double step)
    // if the middle rotor itself is on its notch.
    if (rightAtTurn || middleAtTurn) {
      this.rotors[middle].step();
      stepped[middle] = true;
    }

    // Left rotor steps only via the double step (middle on its notch).
    if (middleAtTurn && n >= 3) {
      const left = n - 3;
      this.rotors[left].step();
      stepped[left] = true;
    }

    return stepped;
  }

  private reflect(contact: number): number {
    return this.reflectorMap[contact];
  }

  /**
   * Encode a single alphabetic character, advancing the rotors first.
   * Non-letters are returned unchanged and do NOT advance the rotors
   * (matching how an operator would simply not press a key).
   *
   * The length check matters: toUpperCase can return MULTIPLE characters
   * ('ß' → 'SS', 'ﬁ' → 'FI'), which would otherwise slip past the A–Z
   * range test, encode their first letter, and break reciprocity.
   */
  encodeChar(ch: string): string {
    const upper = ch.toUpperCase();
    if (upper.length !== 1 || upper < 'A' || upper > 'Z') return ch;
    this.advance();
    return this.through(toIndex(upper));
  }

  /** The signal path for one contact index, no stepping. */
  private through(contact: number): string {
    let c = this.plugboard.forward(contact);
    for (let i = this.rotors.length - 1; i >= 0; i--) c = this.rotors[i].forward(c);
    c = this.reflect(c);
    for (let i = 0; i < this.rotors.length; i++) c = this.rotors[i].backward(c);
    c = this.plugboard.forward(c);
    return toChar(c);
  }

  /**
   * Encode a character AND return the full labelled signal path for
   * animation. Advances the rotors first (like a real keypress).
   */
  traceChar(ch: string): Trace {
    const upper = ch.toUpperCase();
    // Same multi-char toUpperCase guard as encodeChar ('ß' → 'SS').
    if (upper.length !== 1 || upper < 'A' || upper > 'Z') {
      return {
        input: ch,
        output: ch,
        steps: [],
        layers: [],
        windows: this.windows,
        stepped: new Array(this.rotors.length).fill(false),
      };
    }
    const stepped = this.advance();
    const steps: TraceStep[] = [];
    const push = (stage: TraceStep['stage'], label: string, contact: number) =>
      steps.push({ stage, label, contact, char: toChar(contact) });

    let c = toIndex(upper);
    push('input', 'Keyboard', c);

    c = this.plugboard.forward(c);
    push('plugboard-in', 'Plugboard', c);

    for (let i = this.rotors.length - 1; i >= 0; i--) {
      c = this.rotors[i].forward(c);
      push('rotor-in', `Rotor ${this.rotors[i].spec.name}`, c);
    }

    c = this.reflect(c);
    push('reflector', `UKW-${this.reflector.name}`, c);

    for (let i = 0; i < this.rotors.length; i++) {
      c = this.rotors[i].backward(c);
      push('rotor-out', `Rotor ${this.rotors[i].spec.name}`, c);
    }

    c = this.plugboard.forward(c);
    push('plugboard-out', 'Plugboard', c);
    push('output', 'Lampboard', c);

    return {
      input: upper,
      output: toChar(c),
      steps,
      layers: this.buildLayers(steps),
      windows: this.windows,
      stepped,
    };
  }

  /**
   * Build the per-layer view from a completed step list, capturing each layer's
   * EFFECTIVE forward map at the current (already-stepped) rotor state plus the
   * exact wires the forward and return passes used. Physical order: plugboard
   * first, then rotors right→left (rightmost first).
   *
   * The signal enters a layer on the previous step's contact, so for step index
   * `i` the incoming contact is `steps[i-1].contact` and the outgoing is
   * `steps[i].contact`.
   */
  private buildLayers(steps: TraceStep[]): TraceLayer[] {
    const n = this.rotors.length;
    const idxIn = (stage: TraceStep['stage'], label?: string) =>
      steps.findIndex((s) => s.stage === stage && (label === undefined || s.label === label));

    const layers: TraceLayer[] = [];

    // Plugboard: identity except for its wired pairs; involution, so the same
    // map serves both directions.
    const plugMap = Array.from({ length: 26 }, (_, k) => this.plugboard.forward(k));
    const pfi = idxIn('plugboard-in');
    const pfo = pfi; // out contact is this step's own contact
    const pri = idxIn('plugboard-out');
    layers.push({
      kind: 'plugboard',
      label: 'Plugboard',
      window: '',
      map: plugMap,
      forwardIn: steps[pfi - 1].contact,
      forwardOut: steps[pfo].contact,
      returnIn: steps[pri - 1].contact,
      returnOut: steps[pri].contact,
      pairs: this.plugboard.pairs.map(([a, b]) => [a, b] as const),
    });

    // Rotors, physical order right→left (the order the forward pass visits them).
    for (let phys = 0; phys < n; phys++) {
      const rotor = this.rotors[n - 1 - phys]; // rightmost first
      const label = `Rotor ${rotor.spec.name}`;
      const map = Array.from({ length: 26 }, (_, k) => rotor.forward(k));
      // forward rotor-in step for this rotor
      const fi = steps.findIndex(
        (s, i) => s.stage === 'rotor-in' && s.label === label && i > 0,
      );
      // return rotor-out step for this rotor
      const ri = steps.findIndex(
        (s, i) => s.stage === 'rotor-out' && s.label === label && i > 0,
      );
      layers.push({
        kind: 'rotor',
        label: rotor.spec.name,
        window: rotor.windowChar,
        map,
        forwardIn: steps[fi - 1].contact,
        forwardOut: steps[fi].contact,
        returnIn: steps[ri - 1].contact,
        returnOut: steps[ri].contact,
      });
    }

    return layers;
  }

  /** Encode a whole string. Non-letters pass through. */
  encode(text: string): string {
    let out = '';
    for (const ch of text) out += this.encodeChar(ch);
    return out;
  }

  /** Snapshot the rotor positions as window letters. */
  snapshot(): { windows: string; rings: string; rotors: string[]; reflector: string } {
    return {
      windows: this.windows,
      rings: this.rotors.map((r) => toChar(r.ring)).join(''),
      rotors: this.rotors.map((r) => r.spec.name),
      reflector: this.reflector.name,
    };
  }
}

/**
 * Normalise a positions/rings setting to `count` window letters. Accepts the
 * letter form ('AAA', 'A A A') or the numeric form historical key sheets used
 * for the Ringstellung ('01 14 21', '1,14,21' — 1 = A … 26 = Z). Mixing the
 * two forms is rejected.
 */
function normaliseTriple(
  value: string | undefined,
  count: number,
  what: string,
): string {
  if (!value) return 'A'.repeat(count);

  if (/\d/.test(value)) {
    const tokens = value.trim().split(/[\s,\-]+/).filter(Boolean);
    if (!tokens.every((t) => /^\d{1,2}$/.test(t))) {
      throw new Error(
        `${what} must be all letters ("AAA") or all numbers 1–26 ("01 14 21"), got "${value}".`,
      );
    }
    if (tokens.length !== count) {
      throw new Error(
        `Expected ${count} numbers for ${what}, got "${value}" (${tokens.length}).`,
      );
    }
    return tokens
      .map((t) => {
        const n = Number(t);
        if (n < 1 || n > 26) {
          throw new Error(`${what} numbers must be 1–26, got "${t}".`);
        }
        return toChar(n - 1);
      })
      .join('');
  }

  const v = value.toUpperCase().replace(/[\s,\-]+/g, '');
  if (v.length !== count) {
    throw new Error(
      `Expected ${count} letters for ${what}, got "${value}" (${v.length}).`,
    );
  }
  if (!/^[A-Z]+$/.test(v)) {
    throw new Error(`${what} must be letters A–Z, got "${value}".`);
  }
  return v;
}

function findDuplicates(names: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const n of names) {
    if (seen.has(n)) dupes.add(n);
    seen.add(n);
  }
  return [...dupes];
}

export { ETW };
