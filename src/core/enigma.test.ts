import { test } from 'node:test';
import assert from 'node:assert/strict';

import { EnigmaMachine, type MachineConfig } from './machine.js';
import { Plugboard } from './plugboard.js';
import { ALPHABET } from './constants.js';

/** Convenience: build a fresh machine from a config. */
const make = (config: MachineConfig): EnigmaMachine => new EnigmaMachine(config);

test('1. known plaintext vector: I,II,III / B / AAA / AAA encodes AAAAA -> BDZGO', () => {
  const m = make({
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'AAA',
    rings: 'AAA',
  });
  assert.equal(m.encode('AAAAA'), 'BDZGO');
});

test('2. self-reciprocity: rich config round-trips a ~35-char message', () => {
  const config: MachineConfig = {
    rotors: ['III', 'I', 'IV'],
    reflector: 'C',
    positions: 'KPQ',
    rings: 'MHR',
    plugboard: 'AB CD EF GH IJ KL',
  };
  const plaintext = 'THEQUICKBROWNFOXJUMPSOVERTHELAZYDOGX'; // 36 letters
  assert.equal(plaintext.length >= 35, true);

  const cipher = make(config).encode(plaintext);
  assert.notEqual(cipher, plaintext);

  const back = make(config).encode(cipher);
  assert.equal(back, plaintext);
});

test('3. no letter ever encodes to itself (reflector property)', () => {
  const config: MachineConfig = {
    rotors: ['II', 'V', 'I'],
    reflector: 'B',
    positions: 'XYZ',
    rings: 'CGH',
    plugboard: 'QW ER',
  };
  for (const ch of ALPHABET) {
    // Fresh machine per letter so the state is identical for every test.
    const m = make(config);
    assert.notEqual(m.encodeChar(ch), ch, `${ch} encoded to itself`);
  }
});

test('4. double-stepping anomaly: I,II,III at ADU steps ADV, AEW, BFX', () => {
  const m = make({
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'ADU',
    rings: 'AAA',
  });
  m.encodeChar('A');
  assert.equal(m.windows, 'ADV');
  m.encodeChar('A');
  assert.equal(m.windows, 'AEW');
  m.encodeChar('A');
  assert.equal(m.windows, 'BFX');
});

test('5. ring setting changes output: rings AAA vs BBB differ for AAAAA', () => {
  const base: MachineConfig = {
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'AAA',
  };
  const a = make({ ...base, rings: 'AAA' }).encode('AAAAA');
  const b = make({ ...base, rings: 'BBB' }).encode('AAAAA');
  assert.notEqual(a, b);
});

test('6. plugboard is an involution at the board level and changes output', () => {
  const withPlug: MachineConfig = {
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'AAA',
    rings: 'AAA',
    plugboard: 'AB',
  };
  const noPlug: MachineConfig = {
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'AAA',
    rings: 'AAA',
  };

  // Board-level involution: A<->B, other letters pass through.
  const board = make(withPlug).plugboard;
  assert.equal(board.encodeChar('A'), 'B');
  assert.equal(board.encodeChar('B'), 'A');
  assert.equal(board.encodeChar('C'), 'C');

  // The trivial-check: the plugboard step of the trace maps A -> B first.
  const t = make(withPlug).traceChar('A');
  const pin = t.steps.find((s) => s.stage === 'plugboard-in');
  assert.ok(pin, 'expected a plugboard-in step');
  assert.equal(pin!.char, 'B');

  // Output differs from the no-plugboard machine.
  assert.notEqual(make(withPlug).encode('AAAAA'), make(noPlug).encode('AAAAA'));
});

test('7. traceChar consistency with encode; step invariants', () => {
  const config: MachineConfig = {
    rotors: ['IV', 'II', 'V'],
    reflector: 'B',
    positions: 'HEL',
    rings: 'LOX',
    plugboard: 'AZ BY CX',
  };
  const message = 'ENIGMAMACHINETESTVECTOR';

  const tracer = make(config);
  let traced = '';
  for (const ch of message) traced += tracer.traceChar(ch).output;

  const encoded = make(config).encode(message);
  assert.equal(traced, encoded);

  // Step invariants for a single letter from a fresh machine.
  const t = make(config).traceChar('A');
  assert.ok(t.steps.length > 0, 'steps should be non-empty for a letter');
  assert.equal(t.steps[0].stage, 'input');
  assert.equal(t.steps[t.steps.length - 1].stage, 'output');
  assert.equal(t.output, t.steps[t.steps.length - 1].char);
});

test('8. non-letters pass through and do NOT advance the rotors', () => {
  // Space is preserved.
  const m = make({ rotors: ['I', 'II', 'III'], reflector: 'B' });
  const withSpace = m.encode('A B');
  assert.equal(withSpace.length, 3);
  assert.equal(withSpace[1], ' ');

  // The letter after a space encodes the same as if the space weren't there:
  // spaces do not step the rotors.
  const spaced = make({ rotors: ['I', 'II', 'III'], reflector: 'B' }).encode('A B');
  const plain = make({ rotors: ['I', 'II', 'III'], reflector: 'B' }).encode('AB');

  assert.equal(spaced[0], plain[0]); // first letter
  assert.equal(spaced[2], plain[1]); // letter after the (non-stepping) space
});

test('9. constructor validation throws on bad configs', () => {
  assert.throws(
    () => make({ rotors: ['I', 'X', 'III'], reflector: 'B' }),
    /Unknown rotor/,
    'unknown rotor',
  );
  assert.throws(
    () => make({ rotors: ['I', 'I', 'III'], reflector: 'B' }),
    /more than once/,
    'duplicate rotor',
  );
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: 'Z' }),
    /Unknown reflector/,
    'unknown reflector',
  );
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: 'B', positions: 'AA' }),
    /Expected 3 letters/,
    'wrong-length positions',
  );
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: 'B', plugboard: 'A' }),
    /Invalid plugboard pair/,
    'plugboard pair too short',
  );
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: 'B', plugboard: 'AA A' }),
    /Invalid plugboard pair/,
    'plugboard token wrong length',
  );
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: 'B', plugboard: 'AA' }),
    /itself/,
    'self-plug',
  );
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: 'B', plugboard: 'AB BC' }),
    /reused/,
    'reused plug letter',
  );
});

test('10. double-notch rotor VI constructs and round-trips reciprocally', () => {
  const config: MachineConfig = {
    rotors: ['VI', 'VII', 'VIII'],
    reflector: 'C',
    positions: 'ZMZ',
    rings: 'ABM',
    plugboard: 'PL UG BD',
  };
  const machine = make(config); // must construct without throwing
  assert.ok(machine instanceof EnigmaMachine);

  const plaintext = 'ATTACKATDAWNXRAY';
  const cipher = make(config).encode(plaintext);
  const back = make(config).encode(cipher);
  assert.equal(back, plaintext);
});

test('11. trace.layers are truthful: effective map reproduces forward wire and return is its inverse', () => {
  const m = make({
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'AAA',
    rings: 'BCD', // non-trivial rings so the effective map != window-A wiring
  });
  // Encode several chars so rotors have actually stepped (window != A).
  m.traceChar('X');
  m.traceChar('Y');
  const t = m.traceChar('H');

  assert.ok(t.layers.length === 4, 'plugboard + 3 rotors');
  for (const L of t.layers) {
    assert.equal(L.map.length, 26);
    // The effective forward map must reproduce the wire the signal actually used.
    assert.equal(
      L.map[L.forwardIn],
      L.forwardOut,
      `${L.label}: effective map must reproduce the forward wire`,
    );
    // The return pass is the inverse of the SAME map.
    assert.equal(
      L.map[L.returnOut],
      L.returnIn,
      `${L.label}: return wire must be the inverse of the same map`,
    );
  }

  // A rotor that has stepped must expose a window other than 'A' here, proving
  // we captured the stepped (effective) wiring rather than the identity.
  const rightmost = t.layers.find((l) => l.kind === 'rotor' && l.label === 'III');
  assert.ok(rightmost && rightmost.window !== 'A', 'rightmost rotor has stepped');
});

test('12. trace.layers is empty for non-letter input', () => {
  const m = make({ rotors: ['I', 'II', 'III'], reflector: 'B' });
  const t = m.traceChar(' ');
  assert.deepEqual(t.layers, []);
  assert.deepEqual(t.steps, []);
});

test('13. plugboard layer exposes its wired pairs; rotors do not', () => {
  const m = make({ rotors: ['I', 'II', 'III'], reflector: 'B', plugboard: 'AB CD EF' });
  const t = m.traceChar('A');
  const plug = t.layers.find((l) => l.kind === 'plugboard');
  assert.ok(plug, 'plugboard layer present');
  assert.deepEqual(plug!.pairs, [
    ['A', 'B'],
    ['C', 'D'],
    ['E', 'F'],
  ]);
  // rotors carry no pairs
  for (const rotor of t.layers.filter((l) => l.kind === 'rotor')) {
    assert.equal(rotor.pairs, undefined);
  }
  // no-plugboard machine -> empty pairs array (not undefined)
  const bare = make({ rotors: ['I', 'II', 'III'], reflector: 'B' });
  const bp = bare.traceChar('A').layers.find((l) => l.kind === 'plugboard');
  assert.deepEqual(bp!.pairs, []);
});

test('14. numeric Ringstellung/positions: "01 14 21" ≡ "ANU", separators and padding accepted', () => {
  const letters = make({
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: 'ANU',
    rings: 'ANU',
  });
  const numeric = make({
    rotors: ['I', 'II', 'III'],
    reflector: 'B',
    positions: '1 14 21',
    rings: '01,14,21',
  });
  // Check the starting state BEFORE encoding (encoding advances the rotors).
  assert.equal(numeric.windows, 'ANU');
  assert.equal(numeric.snapshot().rings, 'ANU');
  assert.equal(numeric.encode('ENIGMA'), letters.encode('ENIGMA'));

  // Bounds and shape are enforced.
  const base = { rotors: ['I', 'II', 'III'], reflector: 'B' };
  assert.throws(() => make({ ...base, rings: '0 1 2' }), /1–26/);
  assert.throws(() => make({ ...base, rings: '1 14 27' }), /1–26/);
  assert.throws(() => make({ ...base, rings: '1 14' }), /Expected 3 numbers/);
  assert.throws(() => make({ ...base, rings: '1 14 A' }), /all letters .* or all numbers/);
});

test('15. multi-char toUpperCase chars (ß, ﬁ) pass through, do not step, keep reciprocity', () => {
  const m = make({ rotors: ['I', 'II', 'III'], reflector: 'B' });
  assert.equal(m.encodeChar('ß'), 'ß');
  assert.equal(m.windows, 'AAA'); // rotors must NOT have stepped
  assert.equal(m.encodeChar('ﬁ'), 'ﬁ');
  assert.equal(m.windows, 'AAA');

  const t = m.traceChar('ß');
  assert.equal(t.input, 'ß');
  assert.equal(t.output, 'ß');
  assert.equal(t.steps.length, 0);
  assert.equal(m.windows, 'AAA');

  // Round trip with a ß embedded: reciprocity must survive.
  const config: MachineConfig = { rotors: ['I', 'II', 'III'], reflector: 'B' };
  const cipher = make(config).encode('STRAßE');
  assert.equal(make(config).encode(cipher), 'STRAßE');
});

test('16. plugboard constructor rejects multi-char/empty elements, uppercases single letters', () => {
  assert.throws(() => new Plugboard([['AB', 'CD']]), /single letters/);
  assert.throws(() => new Plugboard([['', 'A']]), /single letters/);
  assert.throws(() => new Plugboard([['A', 'BC']]), /single letters/);

  const pb = new Plugboard([['a', 'b']]);
  assert.equal(pb.encodeChar('A'), 'B');
  assert.equal(pb.encodeChar('B'), 'A');
  assert.deepEqual(pb.pairs, [['A', 'B']]);
});

test('17. empty/absent reflector throws instead of silently defaulting to B', () => {
  assert.throws(
    () => make({ rotors: ['I', 'II', 'III'], reflector: '' }),
    /Unknown reflector/,
  );
});
