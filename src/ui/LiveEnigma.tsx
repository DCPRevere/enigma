import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import { THEME } from './theme.js';
import RotorBank from './RotorBank.js';
import SignalPath, { idleTrace } from './SignalPath.js';
import Lampboard from './Lampboard.js';
import { EnigmaMachine, type MachineConfig, type Trace } from '../core/machine.js';

export interface LiveEnigmaProps {
  config: MachineConfig;
  /** Per-step reveal delay for the animation of the LAST keypress; default 200. */
  speedMs?: number;
  onExit?: (transcript: { plaintext: string; ciphertext: string }) => void;
}

/**
 * Derive which rotor index (left→right) the signal is currently passing
 * through from a trace step's label ('Rotor III' etc). Returns null if the
 * current step is not inside a rotor. (Copied to keep LiveEnigma self-contained.)
 */
function activeRotorIndex(
  rotorNames: string[],
  label: string | undefined,
): number | null {
  if (!label || !label.startsWith('Rotor ')) return null;
  const name = label.slice('Rotor '.length);
  const idx = rotorNames.indexOf(name);
  return idx >= 0 ? idx : null;
}

/**
 * Interactive, type-into-it live Enigma. Builds the machine ONCE and mutates it
 * as real keystrokes arrive. Each letter advances the rotors, appends to the
 * plaintext/ciphertext buffers, and animates that keypress's signal path
 * step-by-step. Backspace rebuilds the machine from the original config and
 * replays the remaining plaintext so the stateful rotor positions stay correct.
 */
const LiveEnigma: React.FC<LiveEnigmaProps> = ({
  config,
  speedMs = 200,
  onExit,
}) => {
  const { exit } = useApp();

  // Build the machine once. If the config is invalid, capture the error.
  const initial = useMemo(() => {
    try {
      return {
        machine: new EnigmaMachine(config),
        error: null as string | null,
      };
    } catch (e) {
      return { machine: null, error: (e as Error).message };
    }
  }, [config]);

  // Authoritative live machine lives in a ref (mutated across keystrokes).
  const machineRef = useRef<EnigmaMachine | null>(initial.machine);
  const error = initial.error;

  const rotorNames = useMemo(
    () => (initial.machine ? initial.machine.rotors.map((r) => r.spec.name) : []),
    [initial.machine],
  );
  const ringChars = useMemo(
    () => (initial.machine ? initial.machine.snapshot().rings : ''),
    [initial.machine],
  );
  const reflectorName = initial.machine ? initial.machine.reflector.name : config.reflector;

  // Buffers and the current trace to display.
  const [plaintext, setPlaintext] = useState('');
  const [ciphertext, setCiphertext] = useState('');
  const [currentTrace, setCurrentTrace] = useState<Trace | null>(null);
  const [revealedSteps, setRevealedSteps] = useState(0);
  // Window/stepped state to render (mirrors the live machine).
  const [windows, setWindows] = useState(initial.machine ? initial.machine.windows : '');
  const [stepped, setStepped] = useState<boolean[]>(
    rotorNames.map(() => false),
  );

  // Animation timer + mounted guard. A single active timer at a time; starting
  // a new key clears the old one (snap-to-complete, no backlog).
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  // Authoritative buffers, updated SYNCHRONOUSLY inside the keystroke handler.
  // Several keys can arrive in one stdin chunk (a paste, or fast typing) before
  // React re-renders, so the render-closure state would be stale; these refs
  // are what backspace rebuilds and the exit transcript read from.
  const plaintextRef = useRef('');
  const ciphertextRef = useRef('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, []);

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  /** Animate a fresh letter trace from step 0 up to trace.steps.length. */
  const animate = (trace: Trace) => {
    clearTimer();
    setCurrentTrace(trace);
    setRevealedSteps(0);
    const total = trace.steps.length;
    if (total === 0) return;

    let rv = 0;
    const tick = () => {
      if (!mountedRef.current) return;
      rv += 1;
      setRevealedSteps(rv);
      if (rv < total) {
        timerRef.current = setTimeout(tick, speedMs);
      } else {
        timerRef.current = null;
      }
    };
    timerRef.current = setTimeout(tick, speedMs);
  };

  useInput((input, key) => {
    // Quit: Escape or Ctrl-C. Deliberately NOT a letter key — 'q' must be
    // typeable ("QUICK BROWN FOX"). Ctrl-C only reaches us because live mode
    // renders with exitOnCtrlC: false; ink's default handler would exit
    // before this callback and the transcript would never print.
    if (key.escape || (key.ctrl && input === 'c')) {
      clearTimer();
      onExit?.({
        plaintext: plaintextRef.current,
        ciphertext: ciphertextRef.current,
      });
      exit();
      return;
    }

    const machine = machineRef.current;
    if (!machine) return;

    if (key.backspace || key.delete) {
      // Rebuild from the ORIGINAL config and replay the remaining plaintext.
      // Work in code points, not UTF-16 units: a String#slice(0, -1) would
      // split a surrogate pair (emoji) and corrupt both buffers.
      const chars = Array.from(plaintextRef.current);
      const nextChars = chars.slice(0, -1);
      const nextPlain = nextChars.join('');
      let rebuilt: EnigmaMachine;
      try {
        rebuilt = new EnigmaMachine(config);
      } catch {
        return;
      }
      const nextCipher = rebuilt.encode(nextPlain);
      machineRef.current = rebuilt;
      plaintextRef.current = nextPlain;
      ciphertextRef.current = nextCipher;

      // Recompute a static trace for the last remaining LETTER (no
      // animation). Trailing non-letters never pressed a key, so — exactly
      // as when typing them — they leave the signal path showing the last
      // real keypress rather than blanking it.
      clearTimer();
      let lastTrace: Trace | null = null;
      let lastLetter = -1;
      for (let i = nextChars.length - 1; i >= 0; i--) {
        const u = nextChars[i].toUpperCase();
        if (u.length === 1 && u >= 'A' && u <= 'Z') {
          lastLetter = i;
          break;
        }
      }
      if (lastLetter >= 0) {
        // Replay to get that letter's trace with correct pre-state.
        const replay = new EnigmaMachine(config);
        for (let i = 0; i < lastLetter; i++) {
          replay.encodeChar(nextChars[i]);
        }
        lastTrace = replay.traceChar(nextChars[lastLetter]);
      }

      setPlaintext(nextPlain);
      setCiphertext(nextCipher);
      setCurrentTrace(lastTrace);
      setRevealedSteps(lastTrace ? lastTrace.steps.length : 0);
      setWindows(rebuilt.windows);
      setStepped(lastTrace ? lastTrace.stepped : rotorNames.map(() => false));
      return;
    }

    // Printable input. May be SEVERAL characters at once: a paste arrives as a
    // single useInput call carrying the whole pasted string. Feed every
    // character through the machine in order; only the LAST letter's trace is
    // animated (animating a backlog per pasted key would drag).
    if (input && input.length > 0) {
      let plainAdd = '';
      let cipherAdd = '';
      let lastTrace: Trace | null = null;

      for (const ch of input) {
        const upper = ch.toUpperCase();
        const code = ch.charCodeAt(0);
        if (upper.length === 1 && upper >= 'A' && upper <= 'Z') {
          lastTrace = machine.traceChar(upper);
          plainAdd += ch;
          cipherAdd += lastTrace.output;
        } else if (code >= 32 && code !== 127 && (code < 0x80 || code > 0x9f)) {
          // Non-letter (space, punctuation): passes through unchanged and
          // does NOT advance the rotors — like an operator not pressing a
          // key. Control characters are dropped: C0 (< 32), DEL (127) and
          // the C1 range (0x80–0x9F).
          plainAdd += ch;
          cipherAdd += ch;
        }
      }

      if (plainAdd.length === 0) return;
      plaintextRef.current += plainAdd;
      ciphertextRef.current += cipherAdd;
      setPlaintext(plaintextRef.current);
      setCiphertext(ciphertextRef.current);

      if (lastTrace) {
        setWindows(machine.windows);
        setStepped(lastTrace.stepped);
        animate(lastTrace);
      }
      // A purely non-letter chunk leaves the machine state and the current
      // signal-path view exactly as they are. (Overwriting currentTrace with
      // an empty non-letter trace would blank the rotor bank / path / lamp.)
    }
  });

  if (error) {
    return (
      <Box borderStyle="round" borderColor={THEME.input} paddingX={1} flexDirection="column">
        <Text color={THEME.input} bold>
          Configuration error
        </Text>
        <Text color={THEME.text}>{error}</Text>
        <Text color={THEME.textDim}>press Esc to quit</Text>
      </Box>
    );
  }

  const displayRevealed = currentTrace
    ? Math.min(revealedSteps, currentTrace.steps.length)
    : 0;
  const currentStep =
    currentTrace && displayRevealed > 0
      ? currentTrace.steps[displayRevealed - 1]
      : undefined;

  const activeIndex = activeRotorIndex(rotorNames, currentStep?.label);
  const reflectorActive = currentStep?.stage === 'reflector';
  // Nothing typed yet (or backspaced to empty): show the machine's current
  // tables unlit instead of dropping the SIGNAL PATH box, so the layout
  // stays put and the first keypress just lights the wires. Built from the
  // LIVE machine, not initial.machine — after a backspace the live machine
  // is a fresh rebuild and the original holds stale, already-stepped
  // positions.
  const displayTrace =
    currentTrace ?? (machineRef.current ? idleTrace(machineRef.current) : null);
  const litLamp =
    currentTrace &&
    currentTrace.steps.length > 0 &&
    displayRevealed >= currentTrace.steps.length
      ? currentTrace.output
      : null;

  return (
    <Box flexDirection="column">
      {/* Header */}
      <Box
        borderStyle="double"
        borderColor={THEME.brass}
        paddingX={1}
        flexDirection="column"
      >
        <Text color={THEME.amber} bold>
          ENIGMA M3 · LIVE
        </Text>
        <Text color={THEME.textDim}>
          {'Rotors '}
          <Text color={THEME.text}>{rotorNames.join(' · ')}</Text>
          {'   Reflector '}
          <Text color={THEME.reflector}>{`UKW-${reflectorName}`}</Text>
          {'   Rings '}
          <Text color={THEME.text}>{ringChars}</Text>
        </Text>
        <Text color={THEME.textDim}>
          type to encrypt · Backspace to undo · Esc or Ctrl-C to quit
        </Text>
      </Box>

      <RotorBank
        rotorNames={rotorNames}
        windows={windows}
        reflectorName={reflectorName}
        ringChars={ringChars}
        stepped={stepped}
        activeIndex={activeIndex}
        reflectorActive={reflectorActive}
      />

      {displayTrace ? (
        <SignalPath
          trace={displayTrace}
          revealedSteps={displayRevealed}
          reflector={reflectorName}
        />
      ) : null}

      <Lampboard lit={litLamp} />

      {/* Plaintext buffer */}
      <Box
        borderStyle="round"
        borderColor={THEME.input}
        paddingX={1}
        flexDirection="column"
      >
        <Text color={THEME.input} bold>
          {' PLAINTEXT '}
        </Text>
        <Text color={THEME.text} wrap="wrap">
          {plaintext}
          <Text color={THEME.glow}>▉</Text>
        </Text>
      </Box>

      {/* Ciphertext buffer */}
      <Box
        borderStyle="round"
        borderColor={THEME.output}
        paddingX={1}
        flexDirection="column"
      >
        <Text color={THEME.output} bold>
          {' CIPHERTEXT '}
        </Text>
        <Text color={THEME.text} wrap="wrap">
          {ciphertext}
        </Text>
      </Box>
    </Box>
  );
};

export default LiveEnigma;
