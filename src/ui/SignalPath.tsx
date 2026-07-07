import React from 'react';
import { Box, Text } from 'ink';
import { THEME, passOfStage, passColor } from './theme.js';
import type { Trace, TraceStep } from '../core/machine.js';

export interface SignalPathProps {
  /** The full trace for the current character. */
  trace: Trace;
  /** How many steps to show so far (drives the reveal animation). */
  revealedSteps: number;
}

/** A short bracketed label for a step, e.g. '[III]', '[Plug]', '(UKW-B)'. */
function shortLabel(step: TraceStep): string {
  switch (step.stage) {
    case 'input':
      return 'KBD';
    case 'plugboard-in':
    case 'plugboard-out':
      return 'Plug';
    case 'rotor-in':
    case 'rotor-out':
      return step.label.replace('Rotor ', '');
    case 'reflector':
      return step.label; // UKW-B
    case 'output':
      return 'Lamp';
  }
}

/** One node in the path: the component label above, the wire letter below. */
const Node: React.FC<{
  step: TraceStep;
  current: boolean;
}> = ({ step, current }) => {
  const pass = passOfStage(step.stage);
  const reflector = step.stage === 'reflector';
  const restColor = passColor(pass);
  const color = current ? THEME.glowHot : restColor;
  const bracket = reflector ? ['(', ')'] : ['[', ']'];
  return (
    <Box flexDirection="column" alignItems="center" marginRight={0}>
      <Text color={current ? THEME.glow : THEME.textDim}>
        {bracket[0]}
        {shortLabel(step)}
        {bracket[1]}
      </Text>
      <Box paddingX={1}>
        <Text bold color={color} backgroundColor={current ? THEME.litBg : undefined}>
          {step.char}
        </Text>
      </Box>
    </Box>
  );
};

/** The connecting arrow between two nodes. */
const Arrow: React.FC<{ active: boolean }> = ({ active }) => (
  <Box flexDirection="column" alignItems="center" marginRight={0}>
    <Text> </Text>
    <Text color={active ? THEME.glow : THEME.wireDim}>─▶</Text>
  </Box>
);

/**
 * Visualises a Trace step-by-step. Reveals `revealedSteps` steps; the most
 * recently revealed node glows. Wraps gracefully via flexWrap. When fully
 * revealed, shows the prominent 'input → output' summary with the lit lamp.
 */
const SignalPath: React.FC<SignalPathProps> = ({ trace, revealedSteps }) => {
  const total = trace.steps.length;
  const shown = Math.max(0, Math.min(revealedSteps, total));
  const fullyRevealed = total > 0 && shown >= total;

  // Non-letter: no electrical path.
  if (total === 0) {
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

  const currentIndex = shown - 1;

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

      <Box flexDirection="row" flexWrap="wrap" alignItems="flex-start">
        {trace.steps.slice(0, shown).map((step, i) => {
          const isCurrent = i === currentIndex;
          return (
            <Box key={i} flexDirection="row" alignItems="flex-start">
              {i > 0 ? <Arrow active={isCurrent} /> : null}
              <Node step={step} current={isCurrent} />
            </Box>
          );
        })}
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
