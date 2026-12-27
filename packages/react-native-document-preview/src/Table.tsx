import { forwardRef, memo, useCallback, useMemo, useRef } from 'react';
import { I18nManager, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { finder, type Range } from './find';
import { piecesOf } from './Lines';
import { LongList, useActive, useGoing, type BodyHandle, type BodyProps, type LongListHandle } from './reading';
import type { Look } from './theme';

export interface TableProps extends BodyProps {
  rows: string[][];
  footer: React.ReactElement | null;
}
/** More than anybody looks at on a phone, and as much as it can draw. */
export const MOST_COLUMNS = 60;
const NUMBER = /^[-+\u2212(]?[$\u00a2-\u00a5\u20a0-\u20cf]?\s?-?\d[\d.,\s'\u00a0]*[%)]?\s?[$\u00a2-\u00a5\u20a0-\u20cf]?$/;

export interface Column {
  width: number;
  isNumber: boolean;
}
/** As wide as what most cells hold, and numbers under each other. */
export function columnsOf(rows: string[][], letter: number): Column[] {
  const sample = rows.slice(0, 200);
  const count = Math.min(MOST_COLUMNS, sample.reduce((most, row) => Math.max(most, row.length), 0));
  return Array.from({ length: count }, (_, index) => {
    const cells = sample.map((row) => row[index] ?? '');
    const lengths = cells.map((cell) => Math.max(...cell.split('\n').map((line) => line.length))).sort((a, b) => a - b);
    // Bold letters are wider. One long remark does not make the whole column wide, nor its row very tall.
    const usual = Math.max(lengths[Math.floor(lengths.length * 0.9)] ?? 0, cells[0].length * 1.15, (lengths[lengths.length - 1] ?? 0) / 3);
    // A word in one cell is not cut in two, unless it is as long as an address. Short words can be all wide letters.
    const word = cells.reduce((most, cell) => cell.split(/\s+/).reduce((longest, each) => (each.length <= 20 ? Math.max(longest, each.length) : longest), most), 0);
    const filled = cells.slice(1).filter((cell) => cell.trim());
    return { width: Math.round(Math.min(280, Math.max(56, Math.max(usual, word * 1.2) * letter + 26))), isNumber: filled.length > 0 && filled.every((cell) => NUMBER.test(cell.trim())) };
  });
}
type Found = Map<string, { ranges: Range[]; first: number }>;

const Row = memo(function Row({ row, index, columns, look, found, active, selectable }: { row: string[]; index: number; columns: Column[]; look: Look; found?: Found; active: number; selectable: boolean }) {
  const { colors } = look;
  const isHead = index === 0;
  return (
    <View style={{ flexDirection: 'row', backgroundColor: isHead ? colors.surface : colors.background, borderBottomWidth: 1, borderColor: colors.border }}>
      {columns.map(({ width, isNumber }, column) => {
        const text = row[column] ?? '';
        const hit = found?.get(`${index} ${column}`);
        return (
          <View key={column} style={{ width, paddingHorizontal: 12, paddingVertical: 9, borderEndWidth: 1, borderColor: colors.border }}>
            <Text selectable={selectable} accessibilityRole={isHead ? 'header' : undefined} style={{ color: colors.text, fontSize: look.fontSize * 0.875, ...(isHead ? look.bold : look.font), ...(isNumber ? { textAlign: I18nManager.isRTL ? 'left' : 'right' } : {}) }}>
              {hit
                ? piecesOf([{ text }], hit.ranges, active - hit.first).map((piece, at) =>
                    piece.mark ? <Text key={at} style={{ backgroundColor: piece.mark === 'active' ? colors.foundActive : colors.found, color: piece.mark === 'active' ? colors.onFoundActive : colors.onFound }}>{piece.text}</Text> : piece.text
                  )
                : text}
            </Text>
          </View>
        );
      })}
    </View>
  );
});

/** A table saved as text, with its first row always in view. */
export const Table = forwardRef<BodyHandle, TableProps>(function Table({ rows, look, query, matchCase, wholeWords, onFound, selectable, bottom, footer }, handle) {
  const { fontScale, width } = useWindowDimensions();
  const columns = useMemo(() => columnsOf(rows, look.fontSize * 0.875 * 0.56 * fontScale), [rows, look.fontSize, fontScale]);
  const [active, setActive] = useActive(`${matchCase} ${wholeWords} ${query}`);
  const { at, found, places, hits, hasQuery } = useMemo(() => {
    const find = finder(query, { matchCase, wholeWords });
    const cells: Found = new Map();
    const where: number[] = [];
    const column: number[] = [];
    const inRow = new Set<number>();
    if (find) rows.forEach((row, index) => row.slice(0, MOST_COLUMNS).forEach((cell, place) => {
      const ranges = find(cell);
      if (!ranges.length) return;
      cells.set(`${index} ${place}`, { ranges, first: where.length });
      inRow.add(index);
      ranges.forEach(() => { where.push(index); column.push(place); });
    }));
    return { at: where, found: cells, places: column, hits: inRow, hasQuery: !!find };
  }, [rows, query, matchCase, wholeWords]);
  const across = useRef<any>(null);
  const room = useRef(0);
  const list = useRef<LongListHandle>(null);
  const sideways = useRef<number | null>(null);
  const goSideways = () => {
    if (sideways.current === null) return;
    const all = columns.reduce((sum, column) => sum + column.width, 0);
    // Read from the right, the iPhone counts from the first column, and Android from the left.
    const x = I18nManager.isRTL && Platform.OS === 'android' ? Math.max(0, all - (room.current || width) - sideways.current) : sideways.current;
    across.current?.scrollTo({ x, animated: false });
  };
  useGoing({
    handle, at, active, setActive, hasQuery, onFound,
    go: (index, now) => {
      sideways.current = Math.max(0, columns.slice(0, places[now]).reduce((sum, column) => sum + column.width, 0) - width / 3);
      goSideways();
      // The first row is always in view.
      if (index) list.current?.scrollTo(index - 1);
    },
  });
  const body = useMemo(() => rows.slice(1), [rows]);
  const renderItem = useCallback((item: string[], place: number) => {
    const index = place + 1;
    return (
    <Row row={item} index={index} columns={columns} look={look} found={hits.has(index) ? found : undefined} active={at[active] === index ? active : -1} selectable={selectable} />
    );
  }, [columns, look, found, hits, at, active, selectable]);
  return (
    <View style={{ flex: 1, backgroundColor: look.colors.background }}>
      <ScrollView ref={across} horizontal style={{ flex: 1 }} onLayout={({ nativeEvent }: { nativeEvent: { layout: { width: number } } }) => { room.current = nativeEvent.layout.width; }} onContentSizeChange={goSideways} onScrollBeginDrag={() => { sideways.current = null; }}>
        <View style={{ flex: 1 }}>
          <Row row={rows[0]} index={0} columns={columns} look={look} found={hits.has(0) ? found : undefined} active={at[active] === 0 ? active : -1} selectable={selectable} />
          <LongList ref={list} items={body} renderItem={renderItem} bottom={bottom} />
        </View>
      </ScrollView>
      {footer}
    </View>
  );
});
