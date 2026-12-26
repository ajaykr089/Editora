import { useState, type ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { toCss } from './css';
import type { TableBlock, TableCell } from './model';
import { blocksToText } from './parse';
import { changeColors } from './RichText';
import { useShared } from './shared';

const NARROWEST = 72;
const PADDING = 10;

/** The width of a character in text of size 1: on average, and in a short word, which may be all wide letters. */
const AVERAGE = 0.54;
const WIDE = 0.7;

/**
 * How wide each column is. A phone has no automatic table layout, so a column is as wide as its longest line would
 * be, between limits that keep it readable and its words whole; a table narrower than the screen is stretched to fill it.
 */
export function columnWidths(table: TableBlock, available: number, textSize: number): number[] {
  const widest = Math.max(NARROWEST, available * 0.6);
  const widths = Array.from({ length: table.columns }, () => NARROWEST);
  for (const cell of table.cells) {
    if (cell.columnSpan > 1) continue;
    const text = blocksToText(cell.blocks);
    const longest = (parts: string[]) => parts.reduce((most, part) => Math.max(most, part.length), 0);
    const content = Math.max(longest(text.split('\n')) * AVERAGE, longest(text.split(/\s+/)) * WIDE) * textSize;
    const hasPicture = cell.blocks.some((block) => block.type === 'image' || block.type === 'gallery' || block.type === 'media');
    const wanted = Math.max(content + PADDING * 2 + 4, hasPicture ? 140 : 0);
    widths[cell.column] = Math.max(widths[cell.column], Math.min(widest, wanted));
  }
  table.widths.forEach((width, column) => {
    if (width) widths[column] = Math.max(48, Math.min(Math.max(widest, 320), width));
  });
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total < available) return widths.map((width) => (width / total) * available);
  // A little too wide is made to fit when no column gets narrower than its content can bear.
  if (total <= available * 1.25) {
    const fitted = widths.map((width) => (width / total) * available);
    if (fitted.every((width) => width >= NARROWEST)) return fitted;
  }
  return widths;
}

export function TableView({ block, renderCell }: { block: TableBlock; renderCell: (cell: TableCell) => ReactNode }) {
  const { theme, maxFontSizeMultiplier } = useShared();
  const { colors } = theme;
  const window = useWindowDimensions();
  const [space, setSpace] = useState(0);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const available = Math.floor((space || Math.max(200, window.width - 32)) - 1);
  const scale = Math.min(window.fontScale || 1, maxFontSizeMultiplier || Infinity);
  const widths = columnWidths(block, available, theme.fontSize * scale);
  const starts = widths.reduce<number[]>((all, width) => [...all, all[all.length - 1] + width], [0]);
  const total = starts[block.columns];
  const merged = block.cells.some((cell) => cell.rowSpan > 1);

  const cellView = (cell: TableCell, index: number, place: Record<string, unknown>, onLayout?: (event: LayoutChangeEvent) => void) => (
    <View
      key={index}
      style={{
        ...place,
        width: starts[cell.column + cell.columnSpan] - starts[cell.column],
        borderEndWidth: 1,
        borderBottomWidth: 1,
        borderColor: colors.border,
        backgroundColor: cell.background ? toCss(cell.background) : cell.header ? colors.tableHeaderBackground : undefined,
      }}
    >
      <View onLayout={onLayout} style={{ padding: PADDING, ...(cell.change ? { backgroundColor: changeColors(cell.change, theme).background } : {}), ...(merged ? {} : { flexGrow: 1 }) }}>
        {renderCell(cell)}
      </View>
    </View>
  );

  let body: ReactNode;
  if (!merged) {
    const rows: Array<Array<[TableCell, number]>> = Array.from({ length: block.rows }, () => []);
    block.cells.forEach((cell, index) => rows[cell.row].push([cell, index]));
    body = rows.map((row, index) => (
      <View key={index} style={{ flexDirection: 'row' }}>
        {row.map(([cell, at]) => cellView(cell, at, {}))}
      </View>
    ));
  } else {
    // Cells that reach over several rows: each is measured, then the rows are made tall enough for what they hold.
    const rowHeights = Array.from({ length: block.rows }, () => 0);
    const bySpan = block.cells.map((cell, index) => ({ cell, height: heights[index] ?? 0 })).sort((a, b) => a.cell.rowSpan - b.cell.rowSpan);
    for (const { cell, height } of bySpan) {
      let missing = height + 1;
      for (let row = cell.row; row < cell.row + cell.rowSpan; row += 1) missing -= rowHeights[row];
      if (missing > 0) rowHeights[cell.row + cell.rowSpan - 1] += missing;
    }
    const tops = rowHeights.reduce<number[]>((all, height) => [...all, all[all.length - 1] + height], [0]);
    const measured = Object.keys(heights).length >= block.cells.length;
    body = (
      <View style={{ height: tops[block.rows], opacity: measured ? 1 : 0 }}>
        {block.cells.map((cell, index) =>
          cellView(
            cell,
            index,
            { position: 'absolute', start: starts[cell.column], top: tops[cell.row], height: measured ? tops[cell.row + cell.rowSpan] - tops[cell.row] : undefined },
            ({ nativeEvent }) => {
              const height = Math.ceil(nativeEvent.layout.height);
              setHeights((all) => (all[index] === height ? all : { ...all, [index]: height }));
            }
          )
        )}
      </View>
    );
  }

  const grid = <View style={{ width: total + 1, borderTopWidth: 1, borderStartWidth: 1, borderColor: colors.border, direction: block.dir }}>{body}</View>;
  return (
    <View onLayout={({ nativeEvent }: LayoutChangeEvent) => setSpace(Math.floor(nativeEvent.layout.width))}>
      {total > available + 1 ? (
        <ScrollView horizontal nestedScrollEnabled>
          {grid}
        </ScrollView>
      ) : (
        grid
      )}
    </View>
  );
}
