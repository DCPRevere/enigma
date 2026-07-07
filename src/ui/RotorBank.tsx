import React from 'react';
import { Box, Text } from 'ink';
import { THEME } from './theme.js';

/**
 * Explicit, decoupled props — no EnigmaMachine dependency so this is trivially
 * testable. Left→right ordering everywhere matches the machine's `windows`.
 */
export interface RotorBankProps {
  /** Rotor names left→right, e.g. ['I','II','III']. */
  rotorNames: string[];
  /** Current window letters left→right, e.g. 'BFX' (must match rotorNames length). */
  windows: string;
  /** Reflector name, e.g. 'B' — rendered as 'UKW-B'. */
  reflectorName: string;
  /** Optional ring setting letters left→right, e.g. 'AAA'. */
  ringChars?: string;
  /** Which rotors advanced on this keypress (left→right). Emphasised with ▲. */
  stepped?: boolean[];
  /**
   * Index of the rotor whose wiring the signal is passing through right now.
   * That rotor glows. `null` = none active.
   */
  activeIndex?: number | null;
  /** When true, the reflector cell glows (signal is at the reflector). */
  reflectorActive?: boolean;
}

/** A single framed window showing a big window letter + label beneath. */
const RotorCell: React.FC<{
  name: string;
  letter: string;
  ring?: string;
  stepped: boolean;
  active: boolean;
}> = ({ name, letter, ring, stepped, active }) => {
  const border = active ? THEME.glow : stepped ? THEME.amber : THEME.brassDim;
  const letterColor = active ? THEME.glowHot : THEME.text;
  return (
    <Box flexDirection="column" alignItems="center" marginRight={1}>
      {/* step indicator sits above the frame so columns stay aligned */}
      <Text color={stepped ? THEME.glow : THEME.wireDim} bold>
        {stepped ? '▲' : ' '}
      </Text>
      <Box borderStyle="round" borderColor={border} paddingX={2}>
        <Text bold color={letterColor} backgroundColor={active ? THEME.litBg : undefined}>
          {letter}
        </Text>
      </Box>
      <Text bold color={active ? THEME.glow : THEME.amber}>
        {name.padStart(3, ' ')}
      </Text>
      {ring !== undefined ? (
        <Text color={THEME.textDim}>ring {ring}</Text>
      ) : (
        <Text color={THEME.textDim}> </Text>
      )}
    </Box>
  );
};

/** The reflector, drawn as a distinct capped (double-border) box. */
const ReflectorCell: React.FC<{ name: string; active: boolean }> = ({ name, active }) => {
  const color = active ? THEME.glow : THEME.reflector;
  return (
    <Box flexDirection="column" alignItems="center" marginRight={1}>
      <Text> </Text>
      <Box
        borderStyle="double"
        borderColor={active ? THEME.glow : THEME.reflectorDim}
        paddingX={1}
      >
        <Text bold color={color} backgroundColor={active ? THEME.litBg : undefined}>
          ◄►
        </Text>
      </Box>
      <Text bold color={color}>
        {`UKW-${name}`}
      </Text>
      <Text color={THEME.textDim}> </Text>
    </Box>
  );
};

/**
 * The rotor bank: reflector on the left (nearest the leftmost rotor), then the
 * rotors left→right. This mirrors the physical machine seen from above, with
 * the reflector behind the leftmost rotor.
 */
const RotorBank: React.FC<RotorBankProps> = ({
  rotorNames,
  windows,
  reflectorName,
  ringChars,
  stepped,
  activeIndex,
  reflectorActive,
}) => {
  return (
    <Box
      borderStyle="round"
      borderColor={THEME.brass}
      paddingX={1}
      flexDirection="column"
    >
      <Text color={THEME.brass} bold>
        {' ROTOR BANK '}
      </Text>
      <Box flexDirection="row" alignItems="flex-start">
        <ReflectorCell name={reflectorName} active={!!reflectorActive} />
        {rotorNames.map((name, i) => (
          <RotorCell
            key={i}
            name={name}
            letter={windows[i] ?? '?'}
            ring={ringChars ? ringChars[i] : undefined}
            stepped={!!stepped?.[i]}
            active={activeIndex === i}
          />
        ))}
      </Box>
    </Box>
  );
};

export default RotorBank;
