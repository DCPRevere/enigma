import React from 'react';
import { Box, Text } from 'ink';
import { THEME } from './theme.js';

/**
 * A pure presentational view of ONE scrambling layer's full 26-letter
 * substitution: an IN row (A..Z) above the OUT row (where each IN letter goes),
 * with the forward and return wires highlighted and a caret row marking the
 * active columns. No machine logic lives here — every value is a prop.
 */
export interface LayerMapProps {
  /** 'Plugboard' or 'Rotor III'. */
  title: string;
  /** e.g. 'window D' or 'this key: H ▸ U'. */
  subtitle?: string;
  /** 26 IN letters (ALPHABET). */
  inRow: string;
  /** 26 OUT letters (toChar(map[i]) for i in 0..25). */
  outRow: string;
  /** Column index (0..25) of the forward wire to highlight (= forwardIn). */
  forwardCol?: number | null;
  /** Column index of the return wire to highlight (= returnOut). */
  returnCol?: number | null;
  /** Forward wire is the current hottest wire. */
  forwardHot?: boolean;
  /** Return wire is the current hottest wire. */
  returnHot?: boolean;
  /** Layer not yet reached -> subdued. */
  dimmed?: boolean;
}

type CellRole = 'forward' | 'return' | 'both';

/** Which special role, if any, a given column plays. */
function roleOf(
  col: number,
  forwardCol?: number | null,
  returnCol?: number | null,
): CellRole | null {
  const isF = forwardCol != null && col === forwardCol;
  const isR = returnCol != null && col === returnCol;
  if (isF && isR) return 'both';
  if (isF) return 'forward';
  if (isR) return 'return';
  return null;
}

/** Foreground colour for a letter cell given its role and hot/dim state. */
function letterColor(
  role: CellRole | null,
  forwardHot: boolean,
  returnHot: boolean,
  dimmed: boolean,
): string {
  if (role === 'both') {
    return forwardHot || returnHot ? THEME.glowHot : THEME.amber;
  }
  if (role === 'forward') {
    return forwardHot ? THEME.glowHot : THEME.amber;
  }
  if (role === 'return') {
    return returnHot ? THEME.glowHot : THEME.reflector;
  }
  return dimmed ? THEME.wireDim : THEME.textDim;
}

/** Whether a role should get the lit background this frame. */
function litBackground(
  role: CellRole | null,
  forwardHot: boolean,
  returnHot: boolean,
): string | undefined {
  if (role == null) return undefined;
  if (role === 'forward' && forwardHot) return THEME.litBg;
  if (role === 'return' && returnHot) return THEME.litBg;
  if (role === 'both' && (forwardHot || returnHot)) return THEME.litBg;
  return undefined;
}

/**
 * Render a row of 26 two-char cells ('L ' = letter + space) so IN and OUT
 * columns stay vertically aligned at 51 chars wide.
 */
const LetterRow: React.FC<{
  letters: string;
  forwardCol?: number | null;
  returnCol?: number | null;
  forwardHot: boolean;
  returnHot: boolean;
  dimmed: boolean;
}> = ({ letters, forwardCol, returnCol, forwardHot, returnHot, dimmed }) => (
  <Box flexDirection="row">
    {letters.split('').map((ch, col) => {
      const role = roleOf(col, forwardCol, returnCol);
      const color = letterColor(role, forwardHot, returnHot, dimmed);
      const bg = litBackground(role, forwardHot, returnHot);
      const bold = role != null;
      return (
        <Text key={col} color={color} bold={bold} backgroundColor={bg}>
          {ch}
          {col < letters.length - 1 ? ' ' : ''}
        </Text>
      );
    })}
  </Box>
);

/** The caret row: '▲' under forwardCol / returnCol, spaces elsewhere. */
const CaretRow: React.FC<{
  width: number;
  forwardCol?: number | null;
  returnCol?: number | null;
  forwardHot: boolean;
  returnHot: boolean;
}> = ({ width, forwardCol, returnCol, forwardHot, returnHot }) => (
  <Box flexDirection="row">
    {Array.from({ length: width }, (_, col) => {
      const role = roleOf(col, forwardCol, returnCol);
      let glyph = ' ';
      let color: string | undefined = undefined;
      if (role === 'forward' || role === 'both') {
        glyph = '▲';
        color = forwardHot ? THEME.glowHot : THEME.amber;
      } else if (role === 'return') {
        glyph = '▲';
        color = returnHot ? THEME.glowHot : THEME.reflector;
      }
      return (
        <Text key={col} color={color}>
          {glyph}
          {col < width - 1 ? ' ' : ''}
        </Text>
      );
    })}
  </Box>
);

/**
 * One layer's full mapping. Two aligned monospace rows (IN over OUT) with the
 * active forward/return columns highlighted and a caret row beneath.
 */
const LayerMap: React.FC<LayerMapProps> = ({
  title,
  subtitle,
  inRow,
  outRow,
  forwardCol,
  returnCol,
  forwardHot = false,
  returnHot = false,
  dimmed = false,
}) => {
  const titleColor = dimmed ? THEME.brassDim : THEME.amber;
  const subColor = dimmed ? THEME.wireDim : THEME.textDim;
  const width = inRow.length;

  return (
    <Box flexDirection="column" marginTop={1}>
      <Box flexDirection="row">
        <Text color={titleColor} bold>
          {title}
        </Text>
        {subtitle ? (
          <Text color={subColor}>{'   ' + subtitle}</Text>
        ) : null}
      </Box>
      <LetterRow
        letters={inRow}
        forwardCol={forwardCol}
        returnCol={returnCol}
        forwardHot={forwardHot}
        returnHot={returnHot}
        dimmed={dimmed}
      />
      <LetterRow
        letters={outRow}
        forwardCol={forwardCol}
        returnCol={returnCol}
        forwardHot={forwardHot}
        returnHot={returnHot}
        dimmed={dimmed}
      />
      <CaretRow
        width={width}
        forwardCol={forwardCol}
        returnCol={returnCol}
        forwardHot={forwardHot}
        returnHot={returnHot}
      />
    </Box>
  );
};

export default LayerMap;
