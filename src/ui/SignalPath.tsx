import React from 'react';
import { Box, Text } from 'ink';
import { THEME } from './theme.js';
import { ALPHABET, REFLECTORS, toChar } from '../core/constants.js';
import LayerMap from './LayerMap.js';
import type { EnigmaMachine, Trace, TraceLayer } from '../core/machine.js';

export interface SignalPathProps {
  /** The full trace for the current character. */
  trace: Trace;
  /** How many steps to show so far (drives the reveal animation). */
  revealedSteps: number;
  /**
   * Reflector name ('B'/'C') to draw when the trace carries no steps (the
   * idle view) — a lit trace names its reflector in its own steps.
   */
  reflector?: string;
}

/**
 * A synthetic trace showing the machine AS IT STANDS: every layer's current
 * substitution table with no signal through it. Live mode renders this before
 * the first keypress (and after backspacing to empty) so the SIGNAL PATH box
 * never vanishes — the first real key just lights the wires. The wire
 * endpoint fields are dummies: with `steps` empty nothing is ever lit, so
 * they are never read.
 */
export function idleTrace(machine: EnigmaMachine): Trace {
  const layers: TraceLayer[] = [
    {
      kind: 'plugboard',
      label: 'Plugboard',
      window: '',
      map: Array.from({ length: 26 }, (_, k) => machine.plugboard.forward(k)),
      forwardIn: 0,
      forwardOut: 0,
      returnIn: 0,
      returnOut: 0,
      pairs: machine.plugboard.pairs,
    },
  ];
  // Physical order right→left, matching a real trace's layer order.
  for (let i = machine.rotors.length - 1; i >= 0; i--) {
    const rotor = machine.rotors[i];
    layers.push({
      kind: 'rotor',
      label: rotor.spec.name,
      window: rotor.windowChar,
      map: Array.from({ length: 26 }, (_, k) => rotor.forward(k)),
      forwardIn: 0,
      forwardOut: 0,
      returnIn: 0,
      returnOut: 0,
    });
  }
  return {
    input: '',
    output: '',
    steps: [],
    layers,
    windows: machine.windows,
    stepped: machine.rotors.map(() => false),
  };
}

/**
 * The forward and return step indices (into trace.steps) for one layer, found
 * robustly by matching the step's stage + label rather than by index maths.
 * The forward wire lights once revealedSteps passes forwardStep; the return
 * wire once it passes returnStep.
 */
interface LayerTiming {
  forwardStep: number;
  returnStep: number;
}

function layerTiming(steps: Trace['steps'], layer: TraceLayer): LayerTiming {
  if (layer.kind === 'plugboard') {
    return {
      forwardStep: steps.findIndex((s) => s.stage === 'plugboard-in'),
      returnStep: steps.findIndex((s) => s.stage === 'plugboard-out'),
    };
  }
  const label = `Rotor ${layer.label}`;
  return {
    forwardStep: steps.findIndex((s) => s.stage === 'rotor-in' && s.label === label),
    returnStep: steps.findIndex((s) => s.stage === 'rotor-out' && s.label === label),
  };
}

/**
 * A compact strip listing the plugboard's wired pairs (A↔B C↔D …), wrapping
 * gracefully for up to 13 pairs. The pair the current keypress actually used is
 * lit hot once its forward (or return) plug step is revealed; all others stay
 * dim. The forward pass used a plug only when forwardIn !== forwardOut, the
 * return pass only when returnIn !== returnOut — a signal that entered on an
 * unplugged letter passes straight through and lights nothing here.
 */
const PlugboardPairs: React.FC<{
  layer: TraceLayer;
  forwardLit: boolean;
  returnLit: boolean;
}> = ({ layer, forwardLit, returnLit }) => {
  const pairs = layer.pairs ?? [];

  if (pairs.length === 0) {
    return (
      <Box paddingLeft={2}>
        <Text color={THEME.textDim}>plugboard: (no pairs — straight through)</Text>
      </Box>
    );
  }

  // The unordered letter-set the used pair connects, if a plug was actually
  // traversed on this key (and its step has been revealed).
  const forwardUsed =
    forwardLit && layer.forwardIn !== layer.forwardOut
      ? new Set([toChar(layer.forwardIn), toChar(layer.forwardOut)])
      : null;
  const returnUsed =
    returnLit && layer.returnIn !== layer.returnOut
      ? new Set([toChar(layer.returnIn), toChar(layer.returnOut)])
      : null;

  const isHot = (a: string, b: string): boolean =>
    (forwardUsed != null && forwardUsed.has(a) && forwardUsed.has(b)) ||
    (returnUsed != null && returnUsed.has(a) && returnUsed.has(b));

  return (
    <Box paddingLeft={2} flexWrap="wrap">
      <Text color={THEME.textDim}>plugboard:</Text>
      {pairs.map(([a, b]) => {
        const hot = isHot(a, b);
        return (
          <Text
            key={`${a}${b}`}
            color={hot ? THEME.glowHot : THEME.textDim}
            bold={hot}
            backgroundColor={hot ? THEME.litBg : undefined}
          >
            {`  ${a}↔${b}`}
          </Text>
        );
      })}
    </Box>
  );
};

/**
 * Visualises a Trace as a vertical stack of full 26-letter substitution tables
 * — one per layer in physical order — with the reflector shown as the
 * turnaround between the downward (forward) and upward (return) passes. Each
 * layer lights TWICE: once for its forward wire, once for its return wire, the
 * return being the same table read in reverse. Reveal is driven by
 * `revealedSteps`; the most recently revealed wire glows hottest.
 */
const SignalPath: React.FC<SignalPathProps> = ({ trace, revealedSteps, reflector }) => {
  const steps = trace.steps;
  const total = steps.length;
  const shown = Math.max(0, Math.min(revealedSteps, total));
  const fullyRevealed = total > 0 && shown >= total;
  // Index of the most recently revealed step (the current, hottest one).
  const currentIndex = shown - 1;
  // No steps but layers present: the idle "machine as it stands" view (see
  // idleTrace) — every table drawn, nothing lit.
  const idle = total === 0;

  // Non-letter: no electrical path. (Only the animate flow gets here — live
  // mode never hands SignalPath a layerless trace.)
  if (trace.layers.length === 0) {
    return (
      <Box
        borderStyle="round"
        borderColor={THEME.brass}
        paddingX={1}
        flexDirection="column"
      >
        <Text color={THEME.brass} bold>
          {' SIGNAL PATH '}
        </Text>
        <Box>
          <Text color={THEME.textDim}>
            {'  '}
            <Text color={THEME.text} bold>
              {JSON.stringify(trace.input)}
            </Text>
            {'  passes through unchanged (no key pressed)'}
          </Text>
        </Box>
      </Box>
    );
  }

  // Reflector: the turnaround. Its step is the one with stage 'reflector'.
  const reflIdx = steps.findIndex((s) => s.stage === 'reflector');
  const reflStep = reflIdx >= 0 ? steps[reflIdx] : null;
  const reflIn = reflIdx > 0 ? steps[reflIdx - 1].contact : null;
  const reflOut = reflStep ? reflStep.contact : null;
  const reflLit = reflIdx >= 0 && shown > reflIdx;
  const reflHot = reflIdx >= 0 && currentIndex === reflIdx;
  // The reflector's fixed wiring, for its full mapping table. Unlike a rotor it
  // never steps, so its window-A wiring IS what it applies every keypress.
  const reflName = reflStep ? reflStep.label.replace(/^UKW-/, '') : (reflector ?? '');
  const reflWiring = REFLECTORS[reflName]?.wiring ?? null;

  return (
    <Box
      borderStyle="round"
      borderColor={THEME.brass}
      paddingX={1}
      flexDirection="column"
    >
      <Text color={THEME.brass} bold>
        {' SIGNAL PATH '}
      </Text>
      <Text color={THEME.textDim}>
        {'down '}
        <Text color={THEME.amber}>▼</Text>
        {' into the reflector, back up '}
        <Text color={THEME.reflector}>▲</Text>
        {' through the same tables'}
      </Text>

      {trace.layers.map((layer, i) => {
        const timing = layerTiming(steps, layer);
        const forwardLit = timing.forwardStep >= 0 && shown > timing.forwardStep;
        const returnLit = timing.returnStep >= 0 && shown > timing.returnStep;
        const forwardHot = currentIndex === timing.forwardStep;
        const returnHot = currentIndex === timing.returnStep;

        const title = layer.kind === 'plugboard' ? 'Plugboard' : `Rotor ${layer.label}`;
        // Idle: no signal yet, so the wire endpoints are meaningless — show
        // only the window letter.
        const subtitle = idle
          ? layer.kind === 'rotor'
            ? `window ${layer.window}`
            : undefined
          : layer.kind === 'plugboard'
            ? `${toChar(layer.forwardIn)} ▸ ${toChar(layer.forwardOut)}`
            : `window ${layer.window}   (${toChar(layer.forwardIn)} ▸ ${toChar(layer.forwardOut)}  back ${toChar(layer.returnIn)} ▸ ${toChar(layer.returnOut)})`;

        return (
          <React.Fragment key={i}>
            <LayerMap
              title={title}
              subtitle={subtitle}
              inRow={ALPHABET}
              outRow={layer.map.map(toChar).join('')}
              forwardCol={forwardLit ? layer.forwardIn : null}
              returnCol={returnLit ? layer.returnOut : null}
              forwardHot={forwardHot}
              returnHot={returnHot}
              dimmed={!forwardLit}
            />
            {layer.kind === 'plugboard' ? (
              <PlugboardPairs
                layer={layer}
                forwardLit={forwardLit}
                returnLit={returnLit}
              />
            ) : null}
          </React.Fragment>
        );
      })}

      {/* Reflector: the turnaround between the down and up passes. Shown as its
          full fixed wiring, with BOTH ends of the used pair lit — the reflector
          wires letters in pairs (X↔J), which is what makes the machine
          reciprocal and why no letter can ever encode to itself. */}
      {reflWiring ? (
        <Box marginTop={1}>
          <LayerMap
            title={`Reflector ${reflName}`}
            subtitle={
              reflIn != null && reflOut != null
                ? `${toChar(reflIn)} ↔ ${toChar(reflOut)}  (turns the signal around — same pair both ways)`
                : undefined
            }
            inRow={ALPHABET}
            outRow={reflWiring}
            // Light both ends of the reflected pair: it is a single symmetric
            // wire, so entry and exit columns are the same physical connection.
            forwardCol={reflLit && reflIn != null ? reflIn : null}
            returnCol={reflLit && reflOut != null ? reflOut : null}
            forwardHot={reflHot}
            returnHot={reflHot}
            dimmed={!reflLit}
          />
        </Box>
      ) : null}

      {/* Prominent input → output summary (idle: the standing prompt). */}
      <Box marginTop={1}>
        {idle ? (
          <Text color={THEME.textDim}>press a key…</Text>
        ) : (
          <>
            <Text color={THEME.input} bold>
              {trace.input}
            </Text>
            <Text color={THEME.textDim}>{'  →  '}</Text>
            {fullyRevealed ? (
              <Text color={THEME.output} bold backgroundColor={THEME.litBg}>
                {` ${trace.output} `}
              </Text>
            ) : (
              <Text color={THEME.wireDim} bold>
                {' · '}
              </Text>
            )}
          </>
        )}
      </Box>
    </Box>
  );
};

export default SignalPath;
