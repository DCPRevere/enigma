import React from 'react';
import { Box, Text } from 'ink';
import { THEME } from './theme.js';

/**
 * The historical Enigma lamp/key layout (Wehrmacht M3). Note:
 *   - top row ends ...Z U I O (Z where a QWERTY 'Y' would sit),
 *   - middle row is offset by half a cell,
 *   - bottom row begins P Y X ...
 *
 * Exported so other components / tests can reuse the exact geometry.
 */
export const LAMP_ROWS: readonly (readonly string[])[] = [
  ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K'],
  ['P', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', 'L'],
] as const;

/** Flat A–Z-in-layout-order list, handy for iteration/tests. */
export const LAMP_ORDER: readonly string[] = LAMP_ROWS.flat();

export interface LampboardProps {
  /** The lit lamp letter (uppercase), or null for none. */
  lit: string | null;
}

const Lamp: React.FC<{ letter: string; lit: boolean }> = ({ letter, lit }) => (
  <Box marginRight={1}>
    <Text
      bold={lit}
      color={lit ? THEME.glowHot : THEME.textDim}
      backgroundColor={lit ? THEME.litBg : undefined}
    >
      {lit ? `(${letter})` : ` ${letter} `}
    </Text>
  </Box>
);

/**
 * The lampboard. Rows are indented to echo the staggered physical layout, and
 * the lit lamp glows brightly while the rest stay dim.
 */
const Lampboard: React.FC<LampboardProps> = ({ lit }) => {
  const active = lit ? lit.toUpperCase() : null;
  return (
    <Box
      borderStyle="round"
      borderColor={THEME.brass}
      paddingX={1}
      flexDirection="column"
    >
      <Text color={THEME.brass} bold>
        {' LAMPBOARD '}
      </Text>
      {LAMP_ROWS.map((row, r) => (
        <Box key={r} marginLeft={r === 1 ? 2 : r === 2 ? 0 : 0} flexDirection="row">
          {row.map((letter) => (
            <Lamp key={letter} letter={letter} lit={active === letter} />
          ))}
        </Box>
      ))}
    </Box>
  );
};

export default Lampboard;
