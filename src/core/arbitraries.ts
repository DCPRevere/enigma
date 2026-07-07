/**
 * fast-check arbitraries for the Enigma core. These generate ONLY valid inputs
 * (distinct rotors, disjoint plugboard pairs, correctly-sized position/ring
 * strings) so that properties test genuine behaviour rather than the
 * constructor's validation. Test-only module — not shipped in the public API.
 */
import fc from 'fast-check';
import { ALPHABET, ROTOR_NAMES, REFLECTOR_NAMES } from './constants.js';
import type { MachineConfig } from './machine.js';

/** A single uppercase letter A–Z. */
export const arbLetter = fc.constantFrom(...ALPHABET.split(''));

/** A message of letters A–Z (may be empty up to `maxLength`). */
export function arbMessage(maxLength = 60): fc.Arbitrary<string> {
  return fc.array(arbLetter, { maxLength }).map((cs) => cs.join(''));
}

/** A non-empty message of letters A–Z. */
export function arbNonEmptyMessage(maxLength = 60): fc.Arbitrary<string> {
  return fc.array(arbLetter, { minLength: 1, maxLength }).map((cs) => cs.join(''));
}

/** `count` distinct rotor names, order significant (left→right). */
export function arbRotorSet(count = 3): fc.Arbitrary<string[]> {
  return fc
    .shuffledSubarray(ROTOR_NAMES, { minLength: count, maxLength: count })
    .filter((r) => r.length === count);
}

/** A reflector name (B or C). */
export const arbReflector = fc.constantFrom(...REFLECTOR_NAMES);

/** A string of `n` letters, e.g. for positions/rings. */
export function arbLetters(n: number): fc.Arbitrary<string> {
  return fc.array(arbLetter, { minLength: n, maxLength: n }).map((cs) => cs.join(''));
}

/**
 * A valid plugboard spec: 0..13 disjoint letter pairs. Built by shuffling the
 * alphabet and taking pairs off the front, guaranteeing no reused letter and no
 * self-plug.
 */
export const arbPlugboard: fc.Arbitrary<string> = fc
  .tuple(
    fc.shuffledSubarray(ALPHABET.split(''), { minLength: 26, maxLength: 26 }),
    fc.integer({ min: 0, max: 13 }),
  )
  .map(([letters, nPairs]) => {
    const pairs: string[] = [];
    for (let i = 0; i < nPairs; i++) {
      pairs.push(`${letters[2 * i]}${letters[2 * i + 1]}`);
    }
    return pairs.join(' ');
  });

/**
 * A fully valid MachineConfig with `rotorCount` distinct rotors (default 3),
 * a random reflector, random positions/rings of the right length, and a random
 * valid plugboard. Always constructs without throwing.
 */
export function arbConfig(rotorCount = 3): fc.Arbitrary<MachineConfig> {
  return fc
    .record({
      rotors: arbRotorSet(rotorCount),
      reflector: arbReflector,
      positions: arbLetters(rotorCount),
      rings: arbLetters(rotorCount),
      plugboard: arbPlugboard,
    })
    .map((c) => ({ ...c }));
}

/** A config with a variable number of rotors (1..5) — exercises edge counts. */
export const arbConfigVariable: fc.Arbitrary<MachineConfig> = fc
  .integer({ min: 1, max: 5 })
  .chain((n) => arbConfig(n));
