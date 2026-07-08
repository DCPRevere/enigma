#!/usr/bin/env node
/**
 * enigma-cli entry point. Parses flags/commands with meow, resolves a
 * MachineConfig, and dispatches to the default encrypt/decrypt action, the
 * ink animation, the interactive live mode, or the random key-sheet
 * generator.
 */
import React from 'react';
import { render } from 'ink';
import meow from 'meow';
import { EnigmaMachine } from './core/machine.js';
import type { MachineConfig } from './core/machine.js';
import {
  resolveConfig,
  loadKeyFile,
  randomConfig,
  PRESETS,
  listPresets,
  type RawSettings,
} from './cli/config.js';
import AnimatedEnigma from './ui/AnimatedEnigma.js';
import LiveEnigma from './ui/LiveEnigma.js';

const helpText = `
  ${dim('Enigma M3')} — a historically accurate Enigma machine on the command line.

  ${bold('Usage')}
    $ enigma [text] [options]           ${dim('# encrypt/decrypt text (or stdin)')}
    $ enigma <command> [text] [options]

  ${dim('The Enigma is reciprocal: running ciphertext back through the same')}
  ${dim('settings recovers the plaintext, so encrypt and decrypt are one action.')}

  ${bold('Commands')}
    ${dim('(none)')}             Encrypt/decrypt the given text or stdin ${dim('(default)')}.
    animate, anim      Encrypt with a step-by-step animated signal path (TTY only).
    live               Interactive: type and watch each keypress flow through the machine (TTY only).
    random             Generate and print a random valid key sheet ${dim('(--json for a key file)')}.
    help               Show this help.

  ${bold('Options')}
    -r, --rotors     Rotor names left→right, e.g. "I II III" or "I,II,III".
    -u, --reflector  Reflector: B or C.
    -p, --positions  Grundstellung / start windows, e.g. "AAA".
    -g, --rings      Ringstellung, letters "AAA" or numbers "01 14 21".
    -k, --plugboard  Plugboard pairs, e.g. "AB CD EF".
    -s, --speed      Animation speed multiplier (animate and live): 1 = normal,
                     2 = twice as fast, 0.5 = half speed. Default 1.
        --key-file   Load settings from a JSON key file.
        --preset     Named preset: ${listPresets().join(', ')}.
        --json       With random: print the key sheet as JSON (a valid --key-file).
    -h, --help       Show this help.
    -v, --version    Show version.

  ${bold('Setting precedence')} (later wins)
    defaults  <  --preset  <  --key-file  <  individual flags

  ${bold('Examples')}
    $ enigma "HELLO WORLD"
    $ enigma -r "II IV V" -u B -p ENI -k "EN IG MA" "ATTACK AT DAWN"
    $ echo "SECRET" | enigma --preset kriegsmarine
    $ enigma animate "HELLO" --speed 2      ${dim('# twice as fast')}
    $ enigma live
    $ enigma random --json > key.json       ${dim('# roll a key sheet…')}
    $ enigma --key-file key.json "TOP SECRET"              ${dim('# …and use it')}
    $ enigma --key-file mykey.json -p QEP "QMJID MZAVI"    ${dim('# recover a message')}
`;

const cli = meow(helpText, {
  importMeta: import.meta,
  flags: {
    rotors: { type: 'string', shortFlag: 'r' },
    reflector: { type: 'string', shortFlag: 'u' },
    positions: { type: 'string', shortFlag: 'p' },
    rings: { type: 'string', shortFlag: 'g' },
    plugboard: { type: 'string', shortFlag: 'k' },
    speed: { type: 'number', shortFlag: 's' },
    keyFile: { type: 'string' },
    preset: { type: 'string' },
    json: { type: 'boolean' },
    help: { type: 'boolean', shortFlag: 'h' },
    version: { type: 'boolean', shortFlag: 'v' },
  },
});

// --- tiny ANSI helpers (avoid extra deps) ---------------------------------
function dim(s: string): string {
  return `[2m${s}[0m`;
}
function bold(s: string): string {
  return `[1m${s}[0m`;
}
function red(s: string): string {
  return `[31m${s}[0m`;
}

/** Print a friendly error to stderr and exit non-zero. */
function fail(message: string): never {
  process.stderr.write(red(`Error: ${message}`) + '\n');
  process.exit(1);
}

/**
 * Build a MachineConfig by layering settings in precedence order:
 *   DEFAULT_CONFIG  <  --preset  <  --key-file  <  individual flags
 * resolveConfig() supplies the defaults for any field still missing.
 */
function buildConfig(): MachineConfig {
  const flags = cli.flags;
  const raw: RawSettings = {};

  // 1. preset (lowest of the explicit sources)
  if (flags.preset !== undefined) {
    const preset = PRESETS[flags.preset];
    if (!preset) {
      fail(
        `Unknown preset "${flags.preset}". Choose from ${listPresets().join(', ')}.`,
      );
    }
    Object.assign(raw, preset);
  }

  // 2. key file overrides preset
  if (flags.keyFile !== undefined) {
    Object.assign(raw, loadKeyFile(flags.keyFile));
  }

  // 3. individual flags override everything, but only when actually provided
  if (flags.rotors !== undefined) raw.rotors = flags.rotors;
  if (flags.reflector !== undefined) raw.reflector = flags.reflector;
  if (flags.positions !== undefined) raw.positions = flags.positions;
  if (flags.rings !== undefined) raw.rings = flags.rings;
  if (flags.plugboard !== undefined) raw.plugboard = flags.plugboard;

  // resolveConfig fills in DEFAULT_CONFIG for anything still unset.
  return resolveConfig(raw);
}

/** Read all of stdin as a string (used when no inline text is given). */
async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Resolve the text to operate on from the given positional args: inline args
 * win; otherwise read stdin if it is piped (not a TTY). Returns null if no text
 * is available.
 */
async function resolveText(args: string[]): Promise<string | null> {
  const inline = args.join(' ');
  if (inline.length > 0) return inline;
  if (!process.stdin.isTTY) {
    const piped = await readStdin();
    // Trim a single trailing newline that shells commonly append.
    return piped.replace(/\n$/, '');
  }
  return null;
}

/** Render a labelled setting line for a config. */
function describeConfig(config: MachineConfig): string {
  const parts = [
    `rotors ${config.rotors.join(' ')}`,
    `reflector ${config.reflector}`,
    `positions ${config.positions}`,
    `rings ${config.rings}`,
    `plugboard ${config.plugboard && config.plugboard.length ? config.plugboard : '—'}`,
  ];
  return parts.join('  ·  ');
}

/**
 * Encrypt/decrypt: a single operation. The Enigma is reciprocal — running text
 * through the same settings again recovers it — so there is no separate decrypt
 * mode; this is the default action for any bare text.
 */
function runEncode(config: MachineConfig, text: string): void {
  let machine: EnigmaMachine;
  let cipher: string;
  try {
    machine = new EnigmaMachine(config);
    cipher = machine.encode(text);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  // When interactive, show the setting used on stderr so stdout stays clean
  // for piping. When piped, emit only the ciphertext.
  if (process.stdout.isTTY) {
    process.stderr.write(dim(describeConfig(config)) + '\n');
  }
  process.stdout.write(cipher + '\n');
}

/**
 * Convert the --speed multiplier into a per-step delay in ms, shared by the
 * animate and live commands. --speed is a true speed multiplier: 1 = normal,
 * 2 = twice as fast, 0.5 = half speed. Internally the animation is driven by a
 * per-step delay, so we invert: delay = BASE / speed. Clamp to a legible floor
 * so very large speeds don't render an imperceptible blur.
 */
function resolveSpeedMs(): number {
  const BASE_DELAY_MS = 200;
  const MIN_DELAY_MS = 8;
  const speed = cli.flags.speed ?? 1;
  if (speed <= 0 || !Number.isFinite(speed)) {
    fail(`--speed must be a positive number (1 = normal, 2 = twice as fast). Got "${speed}".`);
  }
  return Math.max(MIN_DELAY_MS, BASE_DELAY_MS / speed);
}

/** animate: render the ink UI; fall back to plain encode when not a TTY. */
function runAnimate(config: MachineConfig, text: string): void {
  // Validate --speed even on the non-TTY fallback path: a bad flag value
  // should fail identically whether or not the animation can actually run.
  const speedMs = resolveSpeedMs();
  if (!process.stdout.isTTY) {
    process.stderr.write(
      dim('(stdout is not a TTY — cannot animate; encoding plainly)') + '\n',
    );
    runEncode(config, text);
    return;
  }

  // Validate the config eagerly so config errors are friendly, not React noise.
  try {
    new EnigmaMachine(config);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  const { unmount, waitUntilExit } = render(
    <AnimatedEnigma
      config={config}
      text={text}
      mode="encode"
      speedMs={speedMs}
      onDone={(result) => {
        unmount();
        process.stdout.write(result + '\n');
      }}
    />,
  );

  waitUntilExit().then(() => process.exit(0));
}

/** live: render the interactive ink UI. Requires a TTY (you type into it). */
function runLive(config: MachineConfig): void {
  // BOTH ends must be a TTY: stdout to draw, stdin for raw-mode keystrokes
  // (a piped stdin would crash ink's useInput with a React stack trace).
  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    fail('live mode needs an interactive terminal');
  }

  // Validate the config eagerly so config errors are friendly, not React noise.
  try {
    new EnigmaMachine(config);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  const speedMs = resolveSpeedMs();
  // exitOnCtrlC: false — LiveEnigma handles Ctrl-C itself so it can print
  // the session transcript; ink's default handler would exit silently first.
  const { unmount, waitUntilExit } = render(
    <LiveEnigma
      config={config}
      speedMs={speedMs}
      onExit={({ plaintext, ciphertext }) => {
        unmount();
        process.stdout.write(`in:  ${plaintext}\n`);
        process.stdout.write(`out: ${ciphertext}\n`);
      }}
    />,
    { exitOnCtrlC: false },
  );

  waitUntilExit().then(() => process.exit(0));
}

/** random: print a formatted key sheet to stdout. */
function runRandom(): void {
  const config = randomConfig();

  // --json: emit the key sheet as a JSON object whose keys match the
  // --key-file format, so `enigma random --json > key.json` round-trips.
  if (cli.flags.json) {
    const sheet = {
      rotors: config.rotors,
      reflector: config.reflector,
      positions: config.positions,
      rings: config.rings,
      plugboard: config.plugboard,
    };
    process.stdout.write(JSON.stringify(sheet, null, 2) + '\n');
    return;
  }

  const rows: Array<[string, string]> = [
    ['Rotors', config.rotors.join(' ')],
    ['Reflector', `UKW-${config.reflector}`],
    ['Positions', config.positions ?? ''],
    ['Rings', config.rings ?? ''],
    ['Plugboard', config.plugboard && config.plugboard.length ? config.plugboard : '—'],
  ];

  if (process.stdout.isTTY) {
    const width = Math.max(...rows.map(([, v]) => v.length), 20);
    const line = '─'.repeat(width + 14);
    // Pad PLAIN strings, then style whole lines: padEnd on a string that
    // already contains ANSI codes counts the escape bytes and misaligns the
    // right border.
    const title = `│  ${'ENIGMA M3 KEY SHEET'.padEnd(width + 12)}│`;
    process.stdout.write(bold('┌' + line + '┐') + '\n');
    process.stdout.write(bold(title) + '\n');
    process.stdout.write(bold('├' + line + '┤') + '\n');
    for (const [label, value] of rows) {
      const cell = `  ${label.padEnd(11)}${value}`.padEnd(width + 14);
      process.stdout.write(bold('│') + cell + bold('│') + '\n');
    }
    process.stdout.write(bold('└' + line + '┘') + '\n');
  } else {
    for (const [label, value] of rows) {
      process.stdout.write(`${label.toLowerCase()}: ${value}\n`);
    }
  }
}

/** The subcommands that consume the first positional token. */
const COMMANDS = new Set(['help', 'random', 'animate', 'anim', 'live']);

async function main(): Promise<void> {
  const first = cli.input[0];
  // A leading token is only a command if it's a known one, matched
  // CASE-SENSITIVELY: Enigma messages are conventionally uppercase, so
  // "enigma HELP ME" encrypts the words HELP ME while "enigma help" is the
  // command. Anything unrecognised (and everything after it) is text to
  // encrypt — encrypting is the default action.
  const command = first && COMMANDS.has(first) ? first : null;
  const textArgs = command ? cli.input.slice(1) : cli.input;

  // Bare invocation with no text and nothing piped: show help.
  if (command === 'help' || (command === null && cli.input.length === 0 && process.stdin.isTTY)) {
    cli.showHelp(0);
    return;
  }

  if (command === 'random') {
    runRandom();
    return;
  }

  // live takes NO text argument: type into it interactively. Silently
  // discarding text the user passed would be worse than refusing.
  if (command === 'live') {
    if (textArgs.length > 0) {
      fail(
        `live takes no text — start it and type your message. To animate a fixed text, use: enigma animate "${textArgs.join(' ')}"`,
      );
    }
    runLive(buildConfig());
    return;
  }

  const config = buildConfig();
  const text = await resolveText(textArgs);

  if (command === 'animate' || command === 'anim') {
    if (text === null) {
      process.stderr.write(red('Error: no text to animate.') + '\n\n');
      cli.showHelp(1);
      return;
    }
    runAnimate(config, text);
    return;
  }

  // Default: encrypt/decrypt (the same operation).
  if (text === null) {
    process.stderr.write(red('Error: no text to process.') + '\n\n');
    cli.showHelp(1);
    return;
  }
  runEncode(config, text);
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err));
});
