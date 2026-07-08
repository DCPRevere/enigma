import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_CONFIG,
  PRESETS,
  listPresets,
  loadKeyFile,
  randomConfig,
  resolveConfig,
} from './config.js';
import { EnigmaMachine } from '../core/machine.js';

test('resolveConfig fills defaults for missing fields', () => {
  const cfg = resolveConfig({});
  assert.deepEqual(cfg.rotors, DEFAULT_CONFIG.rotors);
  assert.equal(cfg.reflector, DEFAULT_CONFIG.reflector);
  assert.equal(cfg.positions, DEFAULT_CONFIG.positions);
  assert.equal(cfg.rings, DEFAULT_CONFIG.rings);
  assert.equal(cfg.plugboard, DEFAULT_CONFIG.plugboard);
});

test('resolveConfig normalises a rotors string into an array', () => {
  assert.deepEqual(resolveConfig({ rotors: 'i, ii,  iii' }).rotors, ['I', 'II', 'III']);
  assert.deepEqual(resolveConfig({ rotors: 'VI VII VIII' }).rotors, ['VI', 'VII', 'VIII']);
  assert.deepEqual(resolveConfig({ rotors: ['I', 'v'] }).rotors, ['I', 'V']);
});

test('resolveConfig throws on empty rotor list', () => {
  assert.throws(() => resolveConfig({ rotors: '   ' }), /No rotors/);
  assert.throws(() => resolveConfig({ rotors: [] }), /No rotors/);
});

test('every preset produces a constructible machine', () => {
  for (const name of listPresets()) {
    const cfg = resolveConfig(PRESETS[name]);
    assert.doesNotThrow(
      () => new EnigmaMachine(cfg),
      `preset "${name}" should build a valid machine`,
    );
  }
});

test('every preset round-trips reciprocally', () => {
  const msg = 'THEENIGMAMACHINEWASBROKENATBLETCHLEYPARK';
  for (const name of listPresets()) {
    const cfg = resolveConfig(PRESETS[name]);
    const ct = new EnigmaMachine(cfg).encode(msg);
    const back = new EnigmaMachine(cfg).encode(ct);
    assert.equal(back, msg, `preset "${name}" must be reciprocal`);
    assert.notEqual(ct, msg, `preset "${name}" must actually encrypt`);
  }
});

test('randomConfig produces a valid, reciprocal machine 20x', () => {
  for (let i = 0; i < 20; i++) {
    const cfg = randomConfig();
    assert.doesNotThrow(() => {
      new EnigmaMachine(cfg);
    }, `randomConfig iteration ${i} should be valid`);
    // distinct rotors
    assert.equal(new Set(cfg.rotors).size, cfg.rotors.length);
    // reciprocal
    const ct = new EnigmaMachine(cfg).encode('HELLOWORLD');
    const back = new EnigmaMachine(cfg).encode(ct);
    assert.equal(back, 'HELLOWORLD');
  }
});

test('loadKeyFile: loads valid files, rejects bad files and bad field types with friendly errors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'enigma-keyfile-'));
  const write = (name: string, content: string): string => {
    const p = join(dir, name);
    writeFileSync(p, content);
    return p;
  };

  try {
    // A valid key file round-trips into a working machine.
    const good = write(
      'good.json',
      JSON.stringify({
        rotors: ['II', 'IV', 'V'],
        reflector: 'C',
        positions: 'ABC',
        rings: '01 14 21',
        plugboard: 'AB CD',
      }),
    );
    const cfg = resolveConfig(loadKeyFile(good));
    const m = new EnigmaMachine(cfg);
    assert.equal(m.windows, 'ABC');

    // rotors may also be a plain string.
    const str = write('str.json', JSON.stringify({ rotors: 'I II III' }));
    assert.deepEqual(loadKeyFile(str).rotors, 'I II III');

    // Unknown keys are ignored, not fatal.
    const extra = write('extra.json', JSON.stringify({ rotors: 'I II III', grund: 'ABC' }));
    assert.equal(loadKeyFile(extra).positions, undefined);

    // Friendly failures — never a raw TypeError from deeper layers.
    assert.throws(() => loadKeyFile(join(dir, 'missing.json')), /Could not read key file/);
    assert.throws(() => loadKeyFile(write('bad.json', '{nope')), /not valid JSON/);
    assert.throws(() => loadKeyFile(write('arr.json', '[1,2]')), /must contain a JSON object/);
    assert.throws(() => loadKeyFile(write('null.json', 'null')), /must contain a JSON object/);
    assert.throws(
      () => loadKeyFile(write('num.json', JSON.stringify({ rotors: 42 }))),
      /"rotors" must be a string .* or an array of strings, got a number/,
    );
    assert.throws(
      () => loadKeyFile(write('mixed.json', JSON.stringify({ rotors: ['I', 2] }))),
      /"rotors" must be a string/,
    );
    assert.throws(
      () => loadKeyFile(write('posarr.json', JSON.stringify({ positions: ['A', 'A', 'A'] }))),
      /"positions" must be a string, got an array/,
    );
    assert.throws(
      () => loadKeyFile(write('refl.json', JSON.stringify({ reflector: null }))),
      /"reflector" must be a string, got null/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
