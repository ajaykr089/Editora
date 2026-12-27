import { Fragment, memo } from 'react';
import { I18nManager, Platform, StyleSheet, Text, View } from 'react-native';
import { mixedTrack, type Span, type Track } from './geometry';
import { fill, type DataGridLabels } from './labels';
import { Tick } from './marks';
import type { Look } from './theme';
import type { GridColumn } from './useDataGrid';

/** The column of the checkboxes. */
export const CHECK = '\u0000check';

export interface Placed<Row> {
  column: GridColumn<Row>;
  /** From the left side of its layer. */
  left: number;
  /** In points, with the phone's text size. */
  width: number;
  /** One object for all cells of the column: a cell used again for another row has nothing to compare. */
  box: object;
  text: object;
}

export interface Layer<Row> {
  track: Track;
  items: Placed<Row>[];
  /** Every column of the layer. */
  whole: Span;
}

export interface Sizes {
  rowHeight: number;
  /** The phone's text size, 1 is normal. */
  fontScale: number;
  rtl: boolean;
}

export const sideOf = (align: 'start' | 'center' | 'end', rtl: boolean) => (align === 'center' ? 'center' : (align === 'start') === rtl ? 'right' : 'left');

/** Puts one line in the middle of a box. A line as tall as the box does not: its text is drawn low. */
export function middleOf(height: number, fontSize: number, fontScale: number) {
  if (Platform.OS === 'android') return { textAlignVertical: 'center', includeFontPadding: false };
  const line = Math.round(fontSize * 1.45);
  return { lineHeight: line, paddingTop: Math.max(0, (height - line * fontScale) / 2) };
}

export function layerOf<Row>(columns: readonly { column: GridColumn<Row>; width: number }[], { rowHeight, fontScale, rtl }: Sizes, look: Look): Layer<Row> {
  const track = mixedTrack(columns.map(({ width }) => width));
  return {
    track,
    whole: { first: 0, end: columns.length },
    items: columns.map(({ column, width }, index) => {
      const left = rtl ? track.size - track.offset(index) - width : track.offset(index);
      const box = { position: 'absolute', top: 0, overflow: 'hidden', left, width: width - 1, height: rowHeight - 1 };
      return {
        column, left, width, box,
        text: { ...box, paddingHorizontal: 10, fontSize: look.fontSize, color: look.colors.text, ...look.font, ...middleOf(rowHeight - 1, look.fontSize, fontScale), textAlign: sideOf(column.align, rtl) },
      };
    }),
  };
}

/** What a press on a row does. The same object for as long as the grid lives. */
export interface Touch {
  down: (index: number, x: number, y: number) => void;
  move: (x: number, y: number) => void;
  up: (index: number, x: number, y: number) => void;
  /** An action of a screen reader. */
  act: (index: number, column: string, name: string) => void;
  /** Where a finger came down that is not to press the row. */
  touch: (x: number, y: number) => void;
  /** Whether a finger is still about where it came down. */
  near: (x: number, y: number) => boolean;
  cancel: () => void;
  check: (index: number) => void;
}

/** The state of a row, one letter each: a block is drawn again when its letters change. */
export type Mark = '-' | 's' | 'p';

export interface RowShare<Row> {
  layer: Layer<Row>;
  /** The most columns a row ever has. */
  most: number;
  rowAt: (index: number) => Row | undefined;
  height: number;
  look: Look;
  striped: boolean;
  touch?: Touch;
  /** Only while a screen reader is on: writing a sentence for every cell takes time. */
  reader?: { labels: DataGridLabels; count: number; actions: object[] };
  selectLabel: string;
  nameOf: (row: Row) => string;
}

interface CellProps<Row> {
  placed: Placed<Row>;
  row: Row | undefined;
  /** Only when the cell needs its place: without it, a row that moved is not drawn again. */
  index?: number;
  look: Look;
  selected: boolean;
  share: Pick<RowShare<Row>, 'reader' | 'touch' | 'selectLabel' | 'nameOf'>;
}

const activate = [{ name: 'activate' }];

function CellView<Row>({ placed: { column, box, text }, row, index = 0, look, selected, share: { reader, touch, selectLabel, nameOf } }: CellProps<Row>) {
  if (row === undefined) return <View style={[box, styles.waiting]}><View style={[styles.bar, { backgroundColor: look.colors.waiting }]} /></View>;
  if (column.id === CHECK) {
    return (
      <View
        style={[box, styles.center]}
        accessible
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={fill(selectLabel, { row: nameOf(row) })}
        accessibilityActions={activate}
        onAccessibilityAction={() => touch?.check(index)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch?.touch(pageX, pageY)}
        onResponderRelease={({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch?.near(pageX, pageY) && touch.check(index)}
      >
        <CheckBox look={look} on={selected} />
      </View>
    );
  }
  const { source } = column;
  const words = () => column.text(row);
  const said = reader && {
    accessible: true,
    accessibilityState: { selected },
    accessibilityLabel: fill(reader.labels.cell, { column: column.title, value: words() || reader.labels.emptyCell, row: index + 1, count: reader.count }),
    ...(touch && { accessibilityActions: reader.actions, onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => touch.act(index, column.id, nativeEvent.actionName) }),
  };
  const own = source.cellStyle?.(row);
  // The view is used again for another row, what the app draws in it is not: it may keep state.
  if (source.renderCell) {
    const inner = <Fragment key={index}>{source.renderCell(row, index)}</Fragment>;
    // The grid is laid out from left to right; what the app draws follows the language.
    return <View style={[box, styles.own, own]} {...(!source.interactive && said)}>{I18nManager.isRTL ? <View style={styles.mirrored}>{inner}</View> : inner}</View>;
  }
  // One text and no view around it: half the native views.
  return <Text numberOfLines={1} style={own ? [text, own] : text} {...said}>{words()}</Text>;
}
const Cell = memo(CellView) as typeof CellView;

export const CheckBox = ({ look: { colors }, on, some }: { look: Look; on: boolean; some?: boolean }) => (
  <View style={[styles.check, { borderColor: on || some ? colors.primary : colors.fieldBorder, backgroundColor: on || some ? colors.primary : colors.background }]}>
    {on ? <Tick color={colors.onPrimary} size={14} /> : some ? <View style={{ width: 10, height: 2, backgroundColor: colors.onPrimary }} /> : null}
  </View>
);

interface RowProps<Row> {
  share: RowShare<Row>;
  /** The columns drawn. */
  span: Span;
  index: number;
  mark: Mark;
}

/**
 * The key of an item in a window of at most `most` items: each number comes up once, and an item that
 * comes in gets the one of the item that left.
 */
export const slot = (index: number, most: number) => index % Math.max(1, most);

/**
 * Rows come and go in blocks of this many, each block one view. For each view it draws, React Native on Android looks at
 * all views beside it, so hundreds of cells side by side are slow. A block used again is also moved in one go.
 */
export const BLOCK = 4;

function RowView<Row>({ share, span, index, mark }: RowProps<Row>) {
  const { layer, most, rowAt, height, look, striped, touch, reader } = share;
  const { colors } = look;
  const row = rowAt(index);
  const backgroundColor = mark === 'p' ? colors.pressed : mark === 's' ? colors.selected : striped && index % 2 ? colors.stripe : undefined;
  return (
    <View
      style={[styles.row, { top: (index % BLOCK) * height, height, width: layer.track.size, backgroundColor }]}
      {...(touch && row !== undefined && {
        onStartShouldSetResponder: yes,
        onResponderGrant: ({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch.down(index, pageX, pageY),
        onResponderMove: ({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch.move(pageX, pageY),
        onResponderRelease: ({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch.up(index, pageX, pageY),
        onResponderTerminate: touch.cancel,
      })}
    >
      {layer.items.slice(span.first, span.end).map((placed, at) => (
        <Cell
          key={slot(span.first + at, most)}
          placed={placed}
          row={row}
          index={reader || placed.column.source.renderCell || placed.column.id === CHECK ? index : undefined}
          look={look}
          selected={mark === 's' && (!!reader || placed.column.id === CHECK)}
          share={share}
        />
      ))}
      <View style={[styles.rowLine, { top: height - 1, backgroundColor: colors.border }]} />
    </View>
  );
}
const GridRow = memo(RowView) as typeof RowView;
interface TouchEvent { nativeEvent: { pageX: number; pageY: number } }
const yes = () => true;

interface BlockProps<Row> {
  share: RowShare<Row>;
  span: Span;
  block: number;
  /** One letter for each row. */
  marks: string;
}

function BlockView<Row>({ block, share, span, marks }: BlockProps<Row>) {
  const first = block * BLOCK;
  // Kept as a view: React Native drops views that only place others, and every cell would stand beside every other one.
  return (
    <View collapsable={false} style={[styles.row, { top: first * share.height, height: BLOCK * share.height, width: share.layer.track.size }]}>
      {Array.from(marks, (mark, at) => <GridRow key={at} share={share} span={span} index={first + at} mark={mark as Mark} />)}
    </View>
  );
}
const Block = memo(BlockView) as typeof BlockView;

interface BlocksProps<Row> {
  share: RowShare<Row>;
  blocks: Span;
  mostBlocks: number;
  spanAt: (block: number) => Span;
  marksAt: (block: number) => string;
}

export function Blocks<Row>({ share, blocks, mostBlocks, spanAt, marksAt }: BlocksProps<Row>) {
  const drawn = [];
  for (let block = blocks.first; block < blocks.end; block++) drawn.push(<Block key={slot(block, mostBlocks)} share={share} span={spanAt(block)} block={block} marks={marksAt(block)} />);
  return <>{drawn}</>;
}

/** The lines between columns, each as tall as all rows: one view instead of a border on every cell. */
export function ColumnLines<Row>({ layer, span, height, color }: { layer: Layer<Row>; span: Span; height: number; color: string }) {
  return (
    <>
      {layer.items.slice(span.first, span.end).map(({ column, left, width }) => (
        <View key={column.id} style={[styles.columnLine, { left: left + width - 1, height, backgroundColor: color }]} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 0 },
  rowLine: { position: 'absolute', left: 0, right: 0, height: 1 },
  columnLine: { position: 'absolute', top: 0, width: 1, pointerEvents: 'none' },
  waiting: { justifyContent: 'center', paddingHorizontal: 10 },
  bar: { height: 10, borderRadius: 5, width: '70%' },
  center: { alignItems: 'center', justifyContent: 'center' },
  own: { justifyContent: 'center' },
  mirrored: { flex: 1, justifyContent: 'center', direction: 'rtl' },
  check: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
