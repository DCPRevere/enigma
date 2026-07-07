/**
 * Public API for the enigma-cli core. Import from here to embed the machine
 * in other programs.
 */
export { EnigmaMachine } from './core/machine.js';
export type {
  MachineConfig,
  Trace,
  TraceStep,
  TraceLayer,
} from './core/machine.js';
export { Rotor } from './core/rotor.js';
export { Plugboard } from './core/plugboard.js';
export {
  ALPHABET,
  ROTORS,
  REFLECTORS,
  ROTOR_NAMES,
  REFLECTOR_NAMES,
  ETW,
  toChar,
  toIndex,
  mod26,
} from './core/constants.js';
export type { RotorSpec, ReflectorSpec } from './core/constants.js';
