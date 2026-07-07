import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  PRESETS,
  listPresets,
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
    let machine: EnigmaMachine;
    assert.doesNotThrow(() => {
      machine = new EnigmaMachine(cfg);
    }, `randomConfig iteration ${i} should be valid`);
    // distinct rotors
    assert.equal(new Set(cfg.rotors).size, cfg.rotors.length);
    // reciprocal
    const ct = new EnigmaMachine(cfg).encode('HELLOWORLD');
    const back = new EnigmaMachine(cfg).encode(ct);
    assert.equal(back, 'HELLOWORLD');
  }
});
