/**
 * CLI configuration layer: turns loose flag/JSON input into a validated
 * {@link MachineConfig}, and provides named presets plus a random-config
 * generator. All deep validation is delegated to the EnigmaMachine constructor.
 */
import { readFileSync } from 'node:fs';
import type { MachineConfig } from '../core/machine.js';
import { ALPHABET, REFLECTOR_NAMES, ROTOR_NAMES } from '../core/constants.js';

/** rotors I,II,III / reflector B / positions AAA / rings AAA / no plugboard. */
export const DEFAULT_CONFIG: MachineConfig = {
  rotors: ['I', 'II', 'III'],
  reflector: 'B',
  positions: 'AAA',
  rings: 'AAA',
  plugboard: '',
};

/**
 * A loosely-typed "key sheet": the shape produced by CLI flags or a JSON key
 * file. Every field is optional; missing fields fall back to DEFAULT_CONFIG.
 */
export interface RawSettings {
  /** Rotor names, either an array or a comma/space-separated string. */
  rotors?: string | string[];
  reflector?: string;
  /** Grundstellung / start window letters. */
  positions?: string;
  /** Ringstellung, letters or numbers 1–26. */
  rings?: string;
  plugboard?: string;
}

/** Split a rotors string into an uppercased, non-empty array of names. */
function normaliseRotors(rotors: string | string[]): string[] {
  const parts = Array.isArray(rotors) ? rotors : rotors.split(/[\s,]+/);
  return parts.map((r) => r.trim().toUpperCase()).filter((r) => r.length > 0);
}

/**
 * Merge raw settings over the defaults into a MachineConfig. Does not deeply
 * validate (the EnigmaMachine constructor does), but throws a friendly error
 * if the rotor list resolves to empty.
 */
export function resolveConfig(raw: RawSettings): MachineConfig {
  const rotors =
    raw.rotors === undefined
      ? [...DEFAULT_CONFIG.rotors]
      : normaliseRotors(raw.rotors);

  if (rotors.length === 0) {
    throw new Error('No rotors specified. Provide at least one, e.g. "I,II,III".');
  }

  return {
    rotors,
    reflector: raw.reflector ?? DEFAULT_CONFIG.reflector,
    // Scale the positions/rings defaults to the rotor count, so e.g. a
    // 4-rotor machine with no -p flag gets 'AAAA' rather than a confusing
    // "Expected 4 letters, got AAA" error about a value the user never set.
    positions: raw.positions ?? 'A'.repeat(rotors.length),
    rings: raw.rings ?? 'A'.repeat(rotors.length),
    plugboard: raw.plugboard ?? DEFAULT_CONFIG.plugboard,
  };
}

/**
 * Load a JSON key file and extract only the known RawSettings keys. Throws a
 * friendly Error if the file cannot be read or is not valid JSON.
 */
export function loadKeyFile(path: string): RawSettings {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not read key file "${path}": ${reason}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`Key file "${path}" is not valid JSON: ${reason}`);
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Key file "${path}" must contain a JSON object.`);
  }

  const obj = parsed as Record<string, unknown>;
  const out: RawSettings = {};

  // Validate field TYPES here with friendly errors: a mistyped key file
  // (e.g. {"rotors": 42}) would otherwise surface a raw TypeError like
  // "rotors.split is not a function" from deep inside the config layer.
  const describe = (v: unknown): string =>
    Array.isArray(v) ? 'an array' : v === null ? 'null' : `a ${typeof v}`;
  const asString = (field: string, v: unknown): string => {
    if (typeof v !== 'string') {
      throw new Error(
        `Key file "${path}": "${field}" must be a string, got ${describe(v)}.`,
      );
    }
    return v;
  };

  if (obj.rotors !== undefined) {
    if (typeof obj.rotors === 'string') {
      out.rotors = obj.rotors;
    } else if (
      Array.isArray(obj.rotors) &&
      obj.rotors.every((r) => typeof r === 'string')
    ) {
      out.rotors = obj.rotors as string[];
    } else {
      throw new Error(
        `Key file "${path}": "rotors" must be a string ("I II III") or an array of strings, got ${describe(obj.rotors)}.`,
      );
    }
  }
  if (obj.reflector !== undefined) out.reflector = asString('reflector', obj.reflector);
  if (obj.positions !== undefined) out.positions = asString('positions', obj.positions);
  if (obj.rings !== undefined) out.rings = asString('rings', obj.rings);
  if (obj.plugboard !== undefined) out.plugboard = asString('plugboard', obj.plugboard);
  return out;
}

/** Named historical / demo setups selectable via --preset. */
export const PRESETS: Record<string, RawSettings> = {
  default: {
    rotors: 'I II III',
    reflector: 'B',
    positions: 'AAA',
    rings: 'AAA',
  },
  kriegsmarine: {
    rotors: 'VI VII VIII',
    reflector: 'C',
    positions: 'KMS',
    rings: 'BXA',
    plugboard: 'AT BL DF GJ HM NW OP QY RZ VX',
  },
  demo: {
    rotors: 'II IV V',
    reflector: 'B',
    positions: 'ENI',
    rings: 'AAA',
    plugboard: 'EN IG MA',
  },
};

/** The available preset names, for --help / --list output. */
export function listPresets(): string[] {
  return Object.keys(PRESETS);
}

/** Pick a uniformly random element of an array. */
function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Fisher–Yates shuffle producing a new array. */
function shuffle<T>(arr: readonly T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A random letter A–Z. */
function randomLetter(): string {
  return ALPHABET[Math.floor(Math.random() * 26)];
}

/**
 * Generate a random, always-valid MachineConfig: 3 distinct rotors, a random
 * reflector, random positions/rings, and 4–6 disjoint plugboard pairs.
 */
export function randomConfig(): MachineConfig {
  const rotors = shuffle(ROTOR_NAMES).slice(0, 3);
  const reflector = pick(REFLECTOR_NAMES);

  const positions = Array.from({ length: 3 }, randomLetter).join('');
  const rings = Array.from({ length: 3 }, randomLetter).join('');

  const letters = shuffle(ALPHABET.split(''));
  const pairCount = 4 + Math.floor(Math.random() * 3); // 4, 5 or 6
  const pairs: string[] = [];
  for (let i = 0; i < pairCount; i++) {
    pairs.push(`${letters[i * 2]}${letters[i * 2 + 1]}`);
  }

  return {
    rotors,
    reflector,
    positions,
    rings,
    plugboard: pairs.join(' '),
  };
}
