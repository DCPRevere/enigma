/**
 * Property-based tests for the Enigma core using fast-check. Where the
 * example-based suite in enigma.test.ts pins specific known-answer vectors,
 * this suite asserts INVARIANTS that must hold across the whole key/message
 * space: reciprocity, involutions, bijectivity, wiring integrity, correct
 * stepping, non-letter neutrality and trace/layer truthfulness.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

import { EnigmaMachine, type MachineConfig } from './machine.js';
import { Rotor } from './rotor.js';
import { Plugboard } from './plugboard.js';
import {
  ALPHABET,
  ROTORS,
  REFLECTORS,
  toIndex,
  toChar,
  mod26,
} from './constants.js';
import {
  arbConfig,
  arbConfigVariable,
  arbMessage,
  arbNonEmptyMessage,
  arbLetter,
  arbPlugboard,
} from './arbitraries.js';

const RUNS = 300;

// ---------------------------------------------------------------------------
// Cryptographic invariants
// ---------------------------------------------------------------------------

test('property: reciprocity — dec(enc(m)) === m for any config and message', () => {
  fc.assert(
    fc.property(arbConfigVariable, arbMessage(), (config, msg) => {
      const cipher = new EnigmaMachine(config).encode(msg);
      const back = new EnigmaMachine(config).encode(cipher);
      return back === msg;
    }),
    { numRuns: RUNS },
  );
});

test('property: encryption changes non-empty text (never a no-op)', () => {
  // With overwhelming probability a real Enigma alters at least one letter of a
  // reasonably long message. Assert the ciphertext differs from the plaintext
  // for messages of length >= 5 (short messages can coincidentally fix-point).
  fc.assert(
    fc.property(arbConfig(3), arbNonEmptyMessage(60), (config, msg) => {
      fc.pre(msg.length >= 5);
      const cipher = new EnigmaMachine(config).encode(msg);
      return cipher !== msg;
    }),
    { numRuns: RUNS },
  );
});

test('property: no letter ever encodes to itself, for any config at any state', () => {
  fc.assert(
    fc.property(arbConfig(3), arbLetter, (config, ch) => {
      // Fresh machine per case so the state is identical for the single char.
      const out = new EnigmaMachine(config).encodeChar(ch);
      return out !== ch;
    }),
    { numRuns: RUNS },
  );
});

test('property: each keypress is a bijection over A–Z (a permutation)', () => {
  fc.assert(
    fc.property(arbConfig(3), (config) => {
      // Build 26 machines all at the SAME fresh state, encode each letter once,
      // and assert the 26 outputs are all distinct (a permutation).
      const outputs = new Set<string>();
      for (const ch of ALPHABET) {
        outputs.add(new EnigmaMachine(config).encodeChar(ch));
      }
      return outputs.size === 26;
    }),
    { numRuns: RUNS },
  );
});

// ---------------------------------------------------------------------------
// Component invariants
// ---------------------------------------------------------------------------

test('property: rotor.backward is the exact inverse of rotor.forward', () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...Object.keys(ROTORS)),
      fc.integer({ min: 0, max: 25 }),
      fc.integer({ min: 0, max: 25 }),
      fc.integer({ min: 0, max: 25 }),
      (name, position, ring, contact) => {
        const rotor = new Rotor(ROTORS[name], position, ring);
        return rotor.backward(rotor.forward(contact)) === contact;
      },
    ),
    { numRuns: RUNS },
  );
});

test('property: plugboard is a self-inverse involution for any valid pairing', () => {
  fc.assert(
    fc.property(arbPlugboard, arbLetter, (spec, ch) => {
      const plug = Plugboard.parse(spec);
      const once = plug.encodeChar(ch);
      const twice = plug.encodeChar(once);
      return twice === ch;
    }),
    { numRuns: RUNS },
  );
});

test('property: both reflectors are fixed-point-free involutions', () => {
  for (const name of Object.keys(REFLECTORS)) {
    const wiring = REFLECTORS[name].wiring;
    for (let i = 0; i < 26; i++) {
      const j = toIndex(wiring[i]);
      assert.notEqual(j, i, `reflector ${name}: ${toChar(i)} maps to itself`);
      assert.equal(
        toIndex(wiring[j]),
        i,
        `reflector ${name}: ${toChar(i)}↔${toChar(j)} not symmetric`,
      );
    }
  }
});

// ---------------------------------------------------------------------------
// Wiring-data integrity (validates the constants themselves)
// ---------------------------------------------------------------------------

test('wiring data: every rotor and reflector wiring is a permutation of A–Z', () => {
  const check = (name: string, wiring: string) => {
    assert.equal(wiring.length, 26, `${name} wiring length`);
    assert.equal(new Set(wiring).size, 26, `${name} has a duplicate letter`);
    for (const ch of wiring) {
      assert.ok(ch >= 'A' && ch <= 'Z', `${name} has non-letter ${ch}`);
    }
  };
  for (const [name, spec] of Object.entries(ROTORS)) check(`rotor ${name}`, spec.wiring);
  for (const [name, spec] of Object.entries(REFLECTORS)) check(`reflector ${name}`, spec.wiring);
});

test('wiring data: rotor turnover letters are valid and within A–Z', () => {
  for (const [name, spec] of Object.entries(ROTORS)) {
    assert.ok(spec.turnovers.length >= 1, `rotor ${name} has a turnover`);
    for (const t of spec.turnovers) {
      assert.ok(t.length === 1 && t >= 'A' && t <= 'Z', `rotor ${name} turnover ${t}`);
    }
  }
});

// ---------------------------------------------------------------------------
// Stepping / mechanism invariants
// ---------------------------------------------------------------------------

test('property: rightmost rotor advances exactly once per keypress (mod 26)', () => {
  fc.assert(
    fc.property(arbConfig(3), fc.integer({ min: 1, max: 60 }), (config, n) => {
      const machine = new EnigmaMachine(config);
      const start = toIndex(machine.windows[machine.windows.length - 1]);
      for (let i = 0; i < n; i++) machine.encodeChar('A');
      const end = toIndex(machine.windows[machine.windows.length - 1]);
      return end === mod26(start + n);
    }),
    { numRuns: RUNS },
  );
});

test('property: rotor positions only ever advance forward, never skip backward', () => {
  fc.assert(
    fc.property(arbConfig(3), fc.integer({ min: 1, max: 40 }), (config, n) => {
      const machine = new EnigmaMachine(config);
      let prev = machine.windows;
      for (let i = 0; i < n; i++) {
        machine.encodeChar('A');
        const cur = machine.windows;
        // Each rotor either stayed or advanced by exactly 1 (mod 26).
        for (let r = 0; r < cur.length; r++) {
          const d = mod26(toIndex(cur[r]) - toIndex(prev[r]));
          if (d !== 0 && d !== 1) return false;
        }
        prev = cur;
      }
      return true;
    }),
    { numRuns: RUNS },
  );
});

test('property: double-step — when the middle rotor sits on its notch, the next press advances all three', () => {
  // Rotors I (notch Q), II (notch E), III (notch V). Put the middle rotor II ON
  // its notch letter 'E' and the right rotor away from its own notch. The pawl
  // reading II's notch means the NEXT keypress must advance II (again) AND the
  // left rotor — the double-step anomaly — regardless of the fuzzed left/right
  // window letters. Left != Q-side edge and right chosen to not itself carry.
  fc.assert(
    fc.property(
      arbLetter,
      // right rotor III: any letter that is NOT 'V' (its notch) so it doesn't
      // independently carry the middle on this press; then the ONLY reason the
      // middle moves is its own notch (the double step).
      fc.constantFrom(...ALPHABET.split('').filter((c) => c !== 'V')),
      (left, right) => {
        const config: MachineConfig = {
          rotors: ['I', 'II', 'III'],
          reflector: 'B',
          positions: `${left}E${right}`, // middle II on its notch 'E'
          rings: 'AAA',
        };
        const m = new EnigmaMachine(config);
        m.encodeChar('A');
        const w = m.windows;
        // middle advanced E->F, right advanced by one, AND left advanced by one.
        return (
          w[1] === 'F' &&
          toIndex(w[2]) === mod26(toIndex(right) + 1) &&
          toIndex(w[0]) === mod26(toIndex(left) + 1)
        );
      },
    ),
    { numRuns: RUNS },
  );

  // Anchor with the canonical deterministic chain from ADU.
  const m = new EnigmaMachine({ rotors: ['I', 'II', 'III'], reflector: 'B', positions: 'ADU' });
  m.encodeChar('A');
  assert.equal(m.windows, 'ADV');
  m.encodeChar('A');
  assert.equal(m.windows, 'AEW');
  m.encodeChar('A');
  assert.equal(m.windows, 'BFX'); // double step: all three move
});

// ---------------------------------------------------------------------------
// Non-letter neutrality
// ---------------------------------------------------------------------------

test('property: non-letters pass through and do not affect surrounding letters', () => {
  const arbNoise = fc.stringMatching(/^[^A-Za-z]*$/).map((s) => s.slice(0, 4));
  fc.assert(
    fc.property(arbConfig(3), arbNonEmptyMessage(30), arbNoise, (config, letters, noise) => {
      // Encoding "letters" alone vs. "noise+letters" must give the same cipher
      // for the letter positions, since non-letters never step the rotors.
      const plain = new EnigmaMachine(config).encode(letters);
      const withNoise = new EnigmaMachine(config).encode(noise + letters);
      // Strip the (unchanged) noise prefix from the front of the noisy output.
      return withNoise.slice(noise.length) === plain;
    }),
    { numRuns: RUNS },
  );
});

// ---------------------------------------------------------------------------
// Trace / layer contract (protects the animation)
// ---------------------------------------------------------------------------

test('property: traceChar().output equals encodeChar() for any config/message', () => {
  fc.assert(
    fc.property(arbConfig(3), arbNonEmptyMessage(40), (config, msg) => {
      const a = new EnigmaMachine(config);
      const b = new EnigmaMachine(config);
      for (const ch of msg) {
        if (a.traceChar(ch).output !== b.encodeChar(ch)) return false;
      }
      return true;
    }),
    { numRuns: RUNS },
  );
});

test('property: every trace layer map reproduces the forward wire and inverts the return', () => {
  fc.assert(
    fc.property(arbConfig(3), arbNonEmptyMessage(40), (config, msg) => {
      const m = new EnigmaMachine(config);
      for (const ch of msg) {
        const t = m.traceChar(ch);
        for (const layer of t.layers) {
          if (layer.map.length !== 26) return false;
          if (layer.map[layer.forwardIn] !== layer.forwardOut) return false;
          if (layer.map[layer.returnOut] !== layer.returnIn) return false;
        }
      }
      return true;
    }),
    { numRuns: RUNS },
  );
});

test('property: trace steps are well-formed (first input, last output, output matches)', () => {
  fc.assert(
    fc.property(arbConfig(3), arbLetter, (config, ch) => {
      const t = new EnigmaMachine(config).traceChar(ch);
      if (t.steps.length === 0) return false;
      const first = t.steps[0];
      const last = t.steps[t.steps.length - 1];
      return (
        first.stage === 'input' &&
        last.stage === 'output' &&
        last.char === t.output
      );
    }),
    { numRuns: RUNS },
  );
});

test('property: EVERY declared plugboard pair is actually wired, both ways', () => {
  // The involution property alone cannot catch a board that wires only some
  // of its pairs (identity is an involution too) — assert each pair swaps.
  fc.assert(
    fc.property(arbPlugboard, (spec) => {
      // arbPlugboard yields the spec-string form ("AB CD EF").
      const board = Plugboard.parse(spec);
      const pairs = spec.length === 0 ? [] : spec.split(' ');
      const paired = new Set(pairs.join(''));
      for (const pair of pairs) {
        const [a, b] = pair;
        assert.equal(board.encodeChar(a), b, `${a} must map to ${b}`);
        assert.equal(board.encodeChar(b), a, `${b} must map to ${a}`);
      }
      for (const ch of ALPHABET) {
        if (!paired.has(ch)) {
          assert.equal(board.encodeChar(ch), ch, `unplugged ${ch} must pass through`);
        }
      }
    }),
    { numRuns: RUNS },
  );
});

test('property: lowercase input encodes identically to uppercase', () => {
  fc.assert(
    fc.property(
      arbConfigVariable,
      arbNonEmptyMessage(),
      fc.array(fc.boolean(), { minLength: 0, maxLength: 60 }),
      (config, msg, flips) => {
        // Randomly flip letters to lowercase; output must be unchanged.
        const mixed = Array.from(msg)
          .map((ch, i) => (flips[i % Math.max(flips.length, 1)] ? ch.toLowerCase() : ch))
          .join('');
        const upper = new EnigmaMachine(config).encode(msg);
        const cased = new EnigmaMachine(config).encode(mixed);
        assert.equal(cased, upper);
      },
    ),
    { numRuns: RUNS },
  );
});

test('property: 2-rotor machine — left rotor advances exactly when carried', () => {
  // No historical M3 had two rotors, but the constructor accepts it, so the
  // generalised stepping contract must hold: the left rotor advances iff the
  // right rotor was on a turnover, or the left rotor itself was (pawl rule).
  fc.assert(
    fc.property(
      fc.constantFrom('I', 'II', 'III', 'IV', 'V'),
      fc.constantFrom('VI', 'VII', 'VIII'),
      arbLetter,
      arbLetter,
      (leftName, rightName, leftPos, rightPos) => {
        const m = new EnigmaMachine({
          rotors: [leftName, rightName],
          reflector: 'B',
          positions: leftPos + rightPos,
          rings: 'AA',
        });
        const rightAtTurn = ROTORS[rightName].turnovers.includes(rightPos);
        const leftAtTurn = ROTORS[leftName].turnovers.includes(leftPos);
        const before = m.windows;
        m.encodeChar('A');
        const after = m.windows;
        // Right rotor always advances by exactly one.
        assert.equal(toIndex(after[1]), mod26(toIndex(before[1]) + 1));
        // Left rotor advances iff carried.
        const leftAdvanced = after[0] !== before[0];
        assert.equal(
          leftAdvanced,
          rightAtTurn || leftAtTurn,
          `left rotor advance mismatch at ${before} (rightAtTurn=${rightAtTurn}, leftAtTurn=${leftAtTurn})`,
        );
        if (leftAdvanced) {
          assert.equal(toIndex(after[0]), mod26(toIndex(before[0]) + 1));
        }
      },
    ),
    { numRuns: RUNS },
  );
});
