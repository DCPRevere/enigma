import { RotorSpec, mod26, toIndex } from './constants.js';

/**
 * A single rotor (Walze). Holds its wiring plus its live state:
 *   - position:  the rotational offset (Grundstellung component), 0..25.
 *                Equivalent to the letter currently shown in the window.
 *   - ring:      the Ringstellung, 0..25, which rotates the wiring relative
 *                to the notch/alphabet ring.
 *
 * The forward/backward maps below fold position and ring into the classic
 * "shift in, substitute, shift out" transform so callers pass and receive
 * absolute contact indices (0..25) at the rotor's right/left faces.
 */
export class Rotor {
  readonly spec: RotorSpec;
  /** forward[i]  = wiring substitution entering from the right face. */
  private readonly forwardMap: number[];
  /** inverse of forwardMap: substitution entering from the left face. */
  private readonly backwardMap: number[];
  /** Window position, 0..25 (0 = 'A'). */
  position: number;
  /** Ring setting, 0..25 (0 = 'A' / Ringstellung 01). */
  ring: number;

  constructor(spec: RotorSpec, position = 0, ring = 0) {
    this.spec = spec;
    this.position = mod26(position);
    this.ring = mod26(ring);
    this.forwardMap = new Array(26);
    this.backwardMap = new Array(26);
    for (let i = 0; i < 26; i++) {
      const out = toIndex(spec.wiring[i]);
      this.forwardMap[i] = out;
      this.backwardMap[out] = i;
    }
  }

  /** The letter currently visible in the window. */
  get windowChar(): string {
    return String.fromCharCode(65 + this.position);
  }

  /** True if this rotor is sitting on a turnover position right now. */
  get atTurnover(): boolean {
    return this.spec.turnovers.includes(this.windowChar);
  }

  /** Advance one step. */
  step(): void {
    this.position = mod26(this.position + 1);
  }

  /**
   * Signal travelling right→left (toward the reflector).
   * `contact` is the absolute index arriving at the right face.
   * Returns the absolute index leaving the left face.
   */
  forward(contact: number): number {
    const shift = this.position - this.ring;
    const entry = mod26(contact + shift);
    const wired = this.forwardMap[entry];
    return mod26(wired - shift);
  }

  /**
   * Signal travelling left→right (back from the reflector).
   */
  backward(contact: number): number {
    const shift = this.position - this.ring;
    const entry = mod26(contact + shift);
    const wired = this.backwardMap[entry];
    return mod26(wired - shift);
  }
}
