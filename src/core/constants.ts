/**
 * Historically accurate wiring data for the Wehrmacht/Kriegsmarine Enigma M3.
 *
 * All wiring strings are the 26-letter substitution performed by a component
 * when a signal enters at position A..Z (index 0..25) and the rotor is in its
 * "A" (zero) orientation with ring setting A (Ringstellung 01).
 *
 * Verified against:
 *   - https://en.wikipedia.org/wiki/Enigma_rotor_details
 *   - https://www.cryptomuseum.com/crypto/enigma/wiring.htm
 */

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface RotorSpec {
  readonly name: string;
  /** 26-char wiring: forward substitution at zero orientation, ring A. */
  readonly wiring: string;
  /**
   * Window letter(s) at which the notch engages the pawl of the rotor to its
   * left, i.e. the turnover position. When the rotor steps FROM one of these
   * letters, the rotor to its left advances on that same step.
   */
  readonly turnovers: readonly string[];
}

export interface ReflectorSpec {
  readonly name: string;
  readonly wiring: string;
}

/** Rotors I–VIII of the M3 (rotors I–V shared with the M1/M2, VI–VIII naval). */
export const ROTORS: Readonly<Record<string, RotorSpec>> = {
  I: { name: 'I', wiring: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', turnovers: ['Q'] },
  II: { name: 'II', wiring: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', turnovers: ['E'] },
  III: { name: 'III', wiring: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', turnovers: ['V'] },
  IV: { name: 'IV', wiring: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', turnovers: ['J'] },
  V: { name: 'V', wiring: 'VZBRGITYUPSDNHLXAWMJQOFECK', turnovers: ['Z'] },
  VI: { name: 'VI', wiring: 'JPGVOUMFYQBENHZRDKASXLICTW', turnovers: ['Z', 'M'] },
  VII: { name: 'VII', wiring: 'NZJHGRCXMYSWBOUFAIVLPEKQDT', turnovers: ['Z', 'M'] },
  VIII: { name: 'VIII', wiring: 'FKQHTLXOCBJSPDZRAMEWNIUYGV', turnovers: ['Z', 'M'] },
};

/** Reflectors (Umkehrwalze) available on the M3. */
export const REFLECTORS: Readonly<Record<string, ReflectorSpec>> = {
  B: { name: 'B', wiring: 'YRUHQSLDPXNGOKMIEBFZCWVJAT' },
  C: { name: 'C', wiring: 'FVPJIAOYEDRZXWGCTKUQSBNMHL' },
};

/** Entry wheel (Eintrittswalze): straight-through on the M3. */
export const ETW = ALPHABET;

export const ROTOR_NAMES = Object.keys(ROTORS);
export const REFLECTOR_NAMES = Object.keys(REFLECTORS);

/** A→0 … Z→25 */
export const toIndex = (ch: string): number => ch.charCodeAt(0) - 65;
/** 0→A … 25→Z */
export const toChar = (idx: number): string => ALPHABET[((idx % 26) + 26) % 26];
/** True modulo (handles negatives). */
export const mod26 = (n: number): number => ((n % 26) + 26) % 26;
