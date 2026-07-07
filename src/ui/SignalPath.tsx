import React from 'react';
import { Box, Text } from 'ink';
import { THEME } from './theme.js';
import { ALPHABET, REFLECTORS, toChar } from '../core/constants.js';
import LayerMap from './LayerMap.js';
import type { Trace, TraceLayer } from '../core/machine.js';

export interface SignalPathProps {
  /** The full trace for the current character. */
  trace: Trace;
  /** How many steps to show so far (drives the reveal animation). */
  revealedSteps: number;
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
 * Visualises a Trace as a vertical stack of full 26-letter substitution tables
 * — one per layer in physical order — with the reflector shown as the
 * turnaround between the downward (forward) and upward (return) passes. Each
 * layer lights TWICE: once for its forward wire, once for its return wire, the
 * return being the same table read in reverse. Reveal is driven by
 * `revealedSteps`; the most recently revealed wire glows hottest.
 */
const SignalPath: React.FC<SignalPathProps> = ({ trace, revealedSteps }) => {
  const steps = trace.steps;
  const total = steps.length;
  const shown = Math.max(0, Math.min(revealedSteps, total));
  const fullyRevealed = total > 0 && shown >= total;
  // Index of the most recently revealed step (the current, hottest one).
  const currentIndex = shown - 1;

  // Non-letter: no electrical path.
  if (total === 0 || trace.layers.length === 0) {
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
  const reflName = reflStep ? reflStep.label.replace(/^UKW-/, '') : '';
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
        const subtitle =
          layer.kind === 'plugboard'
            ? `straight-through except wired pairs   (${toChar(layer.forwardIn)} ▸ ${toChar(layer.forwardOut)})`
            : `window ${layer.window}   (${toChar(layer.forwardIn)} ▸ ${toChar(layer.forwardOut)}  back ${toChar(layer.returnIn)} ▸ ${toChar(layer.returnOut)})`;

        return (
          <LayerMap
            key={i}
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
        );
      })}

      {/* Reflector: the turnaround between the down and up passes. Shown as its
          full fixed wiring, with BOTH ends of the used pair lit — the reflector
          wires letters in pairs (X↔J), which is what makes the machine
          reciprocal and why no letter can ever encode to itself. */}
      <Box marginTop={1} flexDirection="column">
        <Box flexDirection="row">
          <Text
            color={reflLit ? THEME.reflector : THEME.reflectorDim}
            bold
            backgroundColor={reflHot ? THEME.litBg : undefined}
          >
            {`══ ${reflStep ? reflStep.label : 'UKW'} ══`}
          </Text>
          {reflIn != null && reflOut != null ? (
            <Text color={reflLit ? THEME.reflector : THEME.reflectorDim}>
              {`  ${toChar(reflIn)} ↔ ${toChar(reflOut)}   turns the signal around (letters wired in pairs)`}
            </Text>
          ) : null}
        </Box>
        {reflWiring ? (
          <LayerMap
            title={`Reflector ${reflName}`}
            subtitle={
              reflIn != null && reflOut != null
                ? `${toChar(reflIn)} ↔ ${toChar(reflOut)}  (same pair both ways)`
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
        ) : null}
      </Box>

      {/* Prominent input → output summary. */}
      <Box marginTop={1}>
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
      </Box>
    </Box>
  );
};

export default SignalPath;
