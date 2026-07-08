import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text } from 'ink';
import { THEME } from './theme.js';
import RotorBank from './RotorBank.js';
import SignalPath from './SignalPath.js';
import Lampboard from './Lampboard.js';
import { EnigmaMachine, type MachineConfig, type Trace } from '../core/machine.js';

export interface AnimatedEnigmaProps {
  config: MachineConfig;
  text: string;
  mode: 'encode';
  /** Milliseconds per revealed step. Defaults to ~90ms. */
  speedMs?: number;
  /** Called once with the full ciphertext when the animation completes. */
  onDone?: (result: string) => void;
}

/**
 * Derive which rotor index (left→right) the signal is currently passing
 * through from a trace step's label ('Rotor III' etc). Returns null if the
 * current step is not inside a rotor.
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
 * Top-level animation. Builds the machine ONCE and walks the ciphertext,
 * revealing each character's signal path step-by-step. All timers live in a
 * single effect with a mounted-guard and cleanup so React strict-mode double
 * effects and unmounts never leak state updates.
 */
const AnimatedEnigma: React.FC<AnimatedEnigmaProps> = ({
  config,
  text,
  speedMs = 90,
  onDone,
}) => {
  // Build the machine once. If the config is invalid, capture the error.
  const { machine, error } = useMemo(() => {
    try {
      return { machine: new EnigmaMachine(config), error: null as string | null };
    } catch (e) {
      return { machine: null, error: (e as Error).message };
    }
  }, [config]);

  const rotorNames = useMemo(
    () => (machine ? machine.rotors.map((r) => r.spec.name) : []),
    [machine],
  );
  const ringChars = useMemo(
    () => (machine ? machine.snapshot().rings : ''),
    [machine],
  );
  const reflectorName = machine ? machine.reflector.name : config.reflector;

  // Precompute every trace up front so rendering is pure state-indexing.
  const traces = useMemo<Trace[]>(() => {
    if (!machine) return [];
    return Array.from(text).map((ch) => machine.traceChar(ch));
  }, [machine, text]);

  const [charIndex, setCharIndex] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [output, setOutput] = useState('');
  const [done, setDone] = useState(false);

  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  // Guarantees onDone fires at most once, even if the effect re-runs (strict
  // mode double-invoke, or a dep like speedMs changing mid-flight).
  const firedRef = useRef(false);
  const fireDone = (result: string) => {
    if (firedRef.current) return;
    firedRef.current = true;
    setDone(true);
    onDoneRef.current?.(result);
  };

  useEffect(() => {
    if (!machine || traces.length === 0) {
      if (!error) {
        // Empty input: immediately done.
        fireDone('');
      }
      return;
    }

    let mounted = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // Local animation cursors (authoritative), mirrored into state for render.
    let ci = 0;
    let rv = 0;
    let acc = '';

    const schedule = (fn: () => void, ms: number) => {
      timer = setTimeout(() => {
        if (mounted) fn();
      }, ms);
    };

    const finish = () => {
      if (!mounted) return;
      fireDone(acc);
    };

    const tick = () => {
      if (!mounted) return;
      const trace = traces[ci];
      const total = trace.steps.length;

      if (rv < total) {
        // Reveal the next step.
        rv += 1;
        setRevealed(rv);
        schedule(tick, speedMs);
        return;
      }

      // This character is fully revealed: commit its output.
      if (rv === total) {
        acc += trace.output;
        setOutput(acc);
        rv = total + 1; // mark "committed"
      }

      // Pause, then advance to the next character (or finish).
      const pause = total === 0 ? Math.max(30, speedMs / 2) : speedMs * 3;
      schedule(() => {
        if (!mounted) return;
        ci += 1;
        if (ci >= traces.length) {
          finish();
          return;
        }
        rv = 0;
        setCharIndex(ci);
        setRevealed(0);
        tick();
      }, pause);
    };

    // Kick off after a short beat so the viewer can orient before wires
    // start lighting. (The rotor windows already show the first keypress's
    // post-step state — the trace is computed key-down.)
    schedule(tick, speedMs);

    return () => {
      mounted = false;
      if (timer) clearTimeout(timer);
    };
  }, [machine, traces, error, speedMs]);

  if (error) {
    return (
      <Box borderStyle="round" borderColor={THEME.input} paddingX={1} flexDirection="column">
        <Text color={THEME.input} bold>
          Configuration error
        </Text>
        <Text color={THEME.text}>{error}</Text>
      </Box>
    );
  }

  const current = traces[charIndex];
  const displayRevealed = Math.min(revealed, current ? current.steps.length : 0);
  const currentStep =
    current && displayRevealed > 0 ? current.steps[displayRevealed - 1] : undefined;

  const activeIndex = activeRotorIndex(rotorNames, currentStep?.label);
  const reflectorActive = currentStep?.stage === 'reflector';
  const litLamp =
    current && displayRevealed >= current.steps.length && current.steps.length > 0
      ? current.output
      : null;

  // The rotor windows reflect the state DURING the current character.
  const windows = current ? current.windows : machine ? machine.windows : '';
  const stepped = current ? current.stepped : rotorNames.map(() => false);

  const total = traces.length;
  const progress = done ? total : Math.min(charIndex + 1, total);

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
          ENIGMA M3
        </Text>
        <Text color={THEME.textDim}>
          {'Rotors '}
          <Text color={THEME.text}>{rotorNames.join(' · ')}</Text>
          {'   Reflector '}
          <Text color={THEME.reflector}>{`UKW-${reflectorName}`}</Text>
          {'   Rings '}
          <Text color={THEME.text}>{ringChars}</Text>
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

      {current ? (
        <SignalPath trace={current} revealedSteps={displayRevealed} />
      ) : null}

      <Lampboard lit={litLamp} />

      {/* Ciphertext accumulator */}
      <Box
        borderStyle="round"
        borderColor={THEME.output}
        paddingX={1}
        flexDirection="column"
      >
        <Text color={THEME.output} bold>
          {' CIPHERTEXT '}
        </Text>
        <Text color={THEME.text}>
          {output}
          {!done ? <Text color={THEME.glow}>▉</Text> : null}
        </Text>
      </Box>

      {/* Footer */}
      <Box paddingX={1}>
        {done ? (
          <Box flexDirection="column">
            <Text color={THEME.output} bold>
              ✓ DONE
            </Text>
            <Text color={THEME.textDim}>
              {'in  '}
              <Text color={THEME.text}>{text}</Text>
            </Text>
            <Text color={THEME.textDim}>
              {'out '}
              <Text color={THEME.output} bold>
                {output}
              </Text>
            </Text>
          </Box>
        ) : (
          <Text color={THEME.textDim}>
            {'char '}
            <Text color={THEME.amber} bold>
              {progress}
            </Text>
            {`/${total}`}
          </Text>
        )}
      </Box>
    </Box>
  );
};

export default AnimatedEnigma;
