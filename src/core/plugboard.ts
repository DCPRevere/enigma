import { ALPHABET, toChar, toIndex } from './constants.js';

/**
 * The Steckerbrett (plugboard). A set of at most 13 disjoint letter pairs.
 * Swapping is an involution: if A↔B then encoding A yields B and B yields A.
 * Unpaired letters pass through unchanged.
 */
export class Plugboard {
  /** map[i] = index that letter i is wired to (identity where unplugged). */
  private readonly map: number[];
  readonly pairs: ReadonlyArray<readonly [string, string]>;

  constructor(pairs: ReadonlyArray<readonly [string, string]> = []) {
    this.map = Array.from({ length: 26 }, (_, i) => i);
    const used = new Set<number>();
    const stored: Array<readonly [string, string]> = [];
    for (const [rawA, rawB] of pairs) {
      // Each element must be EXACTLY one letter. toIndex reads only
      // charCodeAt(0), so without this check 'AB' would silently wire its
      // first letter and '' (charCodeAt → NaN) would corrupt the map.
      const a = String(rawA).toUpperCase();
      const b = String(rawB).toUpperCase();
      if (!/^[A-Z]$/.test(a) || !/^[A-Z]$/.test(b)) {
        throw new Error(
          `Plugboard pair "${rawA}${rawB}" must be two single letters A–Z.`,
        );
      }
      const ia = toIndex(a);
      const ib = toIndex(b);
      if (ia === ib) {
        throw new Error(`Plugboard cannot connect a letter to itself: "${a}".`);
      }
      if (used.has(ia) || used.has(ib)) {
        throw new Error(
          `Plugboard letter reused: "${a}${b}" conflicts with an earlier pair.`,
        );
      }
      used.add(ia);
      used.add(ib);
      this.map[ia] = ib;
      this.map[ib] = ia;
      stored.push([a, b] as const);
    }
    this.pairs = stored;
  }

  /** Swap by index. */
  forward(idx: number): number {
    return this.map[idx];
  }

  /** Swap by letter. */
  encodeChar(ch: string): string {
    return toChar(this.map[toIndex(ch)]);
  }

  /**
   * Parse a plugboard specification such as "AB CD EF" or "AB-CD-EF" into
   * pairs. Whitespace, commas and hyphens are all accepted as separators.
   */
  static parse(spec: string | undefined | null): Plugboard {
    if (!spec || !spec.trim()) return new Plugboard([]);
    const tokens = spec
      .toUpperCase()
      .split(/[\s,\-]+/)
      .filter(Boolean);
    const pairs: Array<readonly [string, string]> = [];
    for (const tok of tokens) {
      if (tok.length !== 2 || !/^[A-Z]{2}$/.test(tok)) {
        throw new Error(
          `Invalid plugboard pair "${tok}". Use two letters, e.g. "AB".`,
        );
      }
      pairs.push([tok[0], tok[1]] as const);
    }
    return new Plugboard(pairs);
  }

  toString(): string {
    return this.pairs.map(([a, b]) => `${a}${b}`).join(' ') || '(none)';
  }
}

export { ALPHABET };
