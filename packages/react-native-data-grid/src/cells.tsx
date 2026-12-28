import { Fragment, memo } from 'react';
import { I18nManager, Platform, StyleSheet, Text, View } from 'react-native';
import { mixedTrack, type Span, type Track } from './geometry';
import { fill, type DataGridLabels } from './labels';
import { Chevron, Tick } from './marks';
import type { Painters, Painter } from './rules';
import type { LineKind } from './structure';
import type { Look } from './theme';
import type { Branch, GridColumn } from './useDataGrid';

/** The column of the checkboxes. */
export const CHECK = '\u0000check';
/** The column that opens the details. */
export const EXPAND = '\u0000expand';
/** A column of the grid itself. */
export const isOwn = (id: string) => id === CHECK || id === EXPAND;

export interface Placed<Row> {
  column: GridColumn<Row>;
  /** From the left side of its layer. */
  left: number;
  /** In points, with the phone's text size. */
  width: number;
  /** One object for all cells of the column: a cell used again for another row has nothing to compare. */
  box: object;
  text: object;
  /** The text in rows of different heights: it begins at the top of each. */
  tallText: object;
  paint?: Painter<Row>;
  /** Has the arrows of a tree. */
  tree?: boolean;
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

/** The same object for the same height. */
const talls = new Map<number, object>();
export function tallOf(rowHeight: number): object {
  let old = talls.get(rowHeight);
  if (!old) {
    if (talls.size > 500) talls.clear();
    talls.set(rowHeight, (old = { height: rowHeight - 1 }));
  }
  return old;
}

export function layerOf<Row>(columns: readonly { column: GridColumn<Row>; width: number }[], { rowHeight, fontScale, rtl }: Sizes, look: Look, painters?: Painters<Row>, tree?: string): Layer<Row> {
  const line = Math.round(look.fontSize * 1.45);
  const pad = Math.max(0, (rowHeight - 1 - line * fontScale) / 2);
  const track = mixedTrack(columns.map(({ width }) => width));
  return {
    track,
    whole: { first: 0, end: columns.length },
    items: columns.map(({ column, width }, index) => {
      const left = rtl ? track.size - track.offset(index) - width : track.offset(index);
      const box = { position: 'absolute', top: 0, overflow: 'hidden', left, width: width - 1, height: rowHeight - 1 };
      const words = { paddingHorizontal: 10, fontSize: look.fontSize, color: look.colors.text, ...look.font, textAlign: sideOf(column.align, rtl) };
      const { height: _, ...open } = box;
      return {
        column, left, width, box,
        text: { ...box, ...words, ...middleOf(rowHeight - 1, look.fontSize, fontScale) },
        tallText: { ...open, ...words, lineHeight: line, paddingTop: pad, paddingBottom: pad, textAlignVertical: 'top', includeFontPadding: false },
        paint: painters?.cell(column.id),
        tree: column.id === tree,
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
  /** Opens or closes the rows below a row, */
  branch: (index: number) => void;
  /** its detail, */
  detail: (index: number) => void;
  /** or a group, by its place. */
  group: (index: number) => void;
}

/** The state of a row, one letter each: a block is drawn again when its letters change. */
export type Mark = '-' | 's' | 'p';

export interface RowShare<Row> {
  layer: Layer<Row>;
  /** The most columns a row ever has. */
  most: number;
  rowAt: (index: number) => Row | undefined;
  kindAt: (line: number) => LineKind;
  refAt: (line: number) => number;
  /** Of most rows. */
  height: number;
  /** Rows have different heights. */
  tall: boolean;
  paintRow?: Painter<Row>;
  branchAt?: (index: number) => Branch | undefined;
  /** For the button of the details: open, closed, or no detail. */
  detailAt?: (index: number) => boolean | undefined;
  groupText: (group: number, columnId: string) => string;
  look: Look;
  striped: boolean;
  touch?: Touch;
  /** Only while a screen reader is on: writing a sentence for every cell takes time. */
  reader?: { labels: DataGridLabels; count: number; actions: object[] };
  selectLabel: string;
  openLabel: string;
  closeLabel: string;
  nameOf: (row: Row) => string;
}

interface CellProps<Row> {
  placed: Placed<Row>;
  row: Row | undefined;
  /** Only when the cell needs its place: without it, a row that moved is not drawn again. */
  index?: number;
  look: Look;
  selected: boolean;
  /** Only in rows that differ from the others. */
  height?: number;
  /** What a rule for the whole row says about texts. */
  tone?: object;
  /** Rows below it, or its detail, can be seen. */
  open?: boolean;
  depth?: number;
  share: Pick<RowShare<Row>, 'reader' | 'touch' | 'selectLabel' | 'openLabel' | 'closeLabel' | 'nameOf'>;
}

const activate = [{ name: 'activate' }];

/** Points a row is moved in for each step down the tree, and that its arrow takes. */
const STEP = 14;
const ARROW = 30;

function CellView<Row>({ placed: { column, box: usual, text: line, tallText, width, paint, tree }, row, index = 0, look, selected, height, tone, open, depth, share: { reader, touch, selectLabel, openLabel, closeLabel, nameOf } }: CellProps<Row>) {
  const box = height === undefined ? usual : [usual, tallOf(height)];
  const text = height === undefined ? line : [tallText, tallOf(height)];
  /** As tall as a row of one line, so that a sign is beside the first line of its row. */
  const firstLine = [styles.firstLine, { height: (usual as { height: number }).height }];
  if (row === undefined) return <View style={[box, styles.waiting]}><View style={[styles.bar, { backgroundColor: look.colors.waiting }]} /></View>;
  if (column.id === CHECK) {
    return (
      <View
        style={box}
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
        <View style={firstLine}><CheckBox look={look} on={selected} /></View>
      </View>
    );
  }
  const rtl = I18nManager.isRTL;
  const arrow = <View style={open && styles.open}><Chevron color={look.colors.mutedText} left={rtl && !open} size={14} /></View>;
  /** Takes the finger instead of the row. */
  const button = (run?: (index: number) => void) => ({
    onStartShouldSetResponder: yes,
    onResponderGrant: ({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch?.touch(pageX, pageY),
    onResponderRelease: ({ nativeEvent: { pageX, pageY } }: TouchEvent) => { if (touch?.near(pageX, pageY)) run?.(index); },
  });
  if (column.id === EXPAND) {
    if (open === undefined) return null;
    return (
      <View style={box} accessible accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={fill(open ? closeLabel : openLabel, { row: nameOf(row) })} accessibilityActions={activate} onAccessibilityAction={() => touch?.detail(index)} {...button(touch?.detail)}>
        <View style={firstLine}>{arrow}</View>
      </View>
    );
  }
  const { source } = column;
  const words = () => column.text(row);
  const said = reader && {
    accessible: true,
    accessibilityState: { selected, ...(open !== undefined && { expanded: open }) },
    accessibilityLabel: fill(reader.labels.cell, { column: column.title, value: words() || reader.labels.emptyCell, row: index + 1, count: reader.count }),
    ...(touch && {
      accessibilityActions: open === undefined ? reader.actions : [...reader.actions, { name: 'branch', label: fill(open ? closeLabel : openLabel, { row: nameOf(row) }) }],
      onAccessibilityAction: ({ nativeEvent }: { nativeEvent: { actionName: string } }) => (nativeEvent.actionName === 'branch' ? touch.branch(index) : touch.act(index, column.id, nativeEvent.actionName)),
    }),
  };
  const mine = source.cellStyle?.(row);
  const painted = paint?.(row);
  const own = tone || painted ? [tone, painted?.style, mine] : mine;
  const bar = painted?.bar && <View style={[styles.valueBar, { [rtl ? 'right' : 'left']: 2, width: Math.round((width - 5) * painted.bar.size), backgroundColor: painted.bar.color }]} />;
  // The arrow is a neighbour of the text: a text cannot have a button in it.
  const branch = tree && depth !== undefined ? Math.min(depth * STEP, width / 3) : -1;
  const moved = branch < 0 ? undefined : { [rtl ? 'paddingRight' : 'paddingLeft']: branch + ARROW };
  const beside = branch < 0 || open === undefined ? null : <View style={[styles.arrow, { [rtl ? 'right' : 'left']: 0, top: 0, width: branch + ARROW, height: '100%', alignItems: rtl ? 'flex-start' : 'flex-end' }]} accessible={false} importantForAccessibility="no-hide-descendants" {...button(touch?.branch)}><View style={[firstLine, styles.arrowSign]}>{arrow}</View></View>;
  // The view is used again for another row, what the app draws in it is not: it may keep state.
  if (source.renderCell) {
    const inner = <Fragment key={index}>{source.renderCell(row, index)}</Fragment>;
    // The grid is laid out from left to right; what the app draws follows the language.
    const least = height === undefined ? undefined : { flex: undefined, minHeight: (usual as { height: number }).height };
    return <View style={[box, !least && styles.own, own, moved]} {...(!source.interactive && said)}>{bar}{rtl || least ? <View style={[styles.own, rtl && styles.mirrored, least]}>{inner}</View> : inner}{beside}</View>;
  }
  // One text and no view around it: half the native views.
  const boxed = !!bar || branch >= 0;
  const cell = <Text numberOfLines={height === undefined || !source.wrap ? 1 : source.wrap === true ? undefined : source.wrap} style={own || moved || boxed ? [text, own, moved, boxed && styles.inBox] : text} {...said}>{words()}</Text>;
  if (!boxed) return cell;
  // Both lie in a box as large as the cell.
  return <View style={box}>{bar}{cell}{beside}</View>;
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
  line: number;
  /** From the top of its block. */
  top: number;
  height: number;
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

function RowView<Row>({ share, span, line, top, height, mark }: RowProps<Row>) {
  const { layer, most, rowAt, kindAt, refAt, tall, look, striped, touch, reader, paintRow, branchAt, detailAt } = share;
  const { colors } = look;
  const index = refAt(line);
  const kind = kindAt(line);
  if (kind === 'detail') return null;
  if (kind === 'group') {
    return (
      <View
        style={[styles.row, { top, height, width: layer.track.size, backgroundColor: colors.surface }]}
        onStartShouldSetResponder={yes}
        onResponderGrant={({ nativeEvent: { pageX, pageY } }: TouchEvent) => touch?.touch(pageX, pageY)}
        onResponderRelease={({ nativeEvent: { pageX, pageY } }: TouchEvent) => { if (touch?.near(pageX, pageY)) touch.group(index); }}
      >
        {layer.items.slice(span.first, span.end).map(({ column, text }, at) => {
          const words = isOwn(column.id) ? '' : share.groupText(index, column.id);
          return words ? <Text key={slot(span.first + at, most)} numberOfLines={1} accessibilityLabel={`${column.title}, ${words}`} style={[text, look.bold]}>{words}</Text> : null;
        })}
        <View style={[styles.rowLine, { top: height - 1, backgroundColor: colors.border }]} />
      </View>
    );
  }
  const row = rowAt(index);
  const painted = row === undefined ? undefined : paintRow?.(row)?.style;
  const { backgroundColor: under, ...tone } = painted ?? {};
  const branch = row === undefined ? undefined : branchAt?.(index);
  const backgroundColor = mark === 'p' ? colors.pressed : mark === 's' ? colors.selected : under ? under : striped && index % 2 ? colors.stripe : undefined;
  return (
    <View
      style={[styles.row, { top, height, width: layer.track.size, backgroundColor }]}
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
          index={reader || placed.column.source.renderCell || isOwn(placed.column.id) || (placed.tree && branch) ? index : undefined}
          height={tall ? height : undefined}
          // On the color of a selected row the usual text is the one that can be read.
          tone={painted && mark === '-' ? toneOf(tone) : undefined}
          open={placed.column.id === EXPAND ? detailAt?.(index) : placed.tree && branch?.parent ? branch.open : undefined}
          depth={placed.tree ? branch?.depth : undefined}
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
const tones = new Map<string, object>();
/** The same object for the same look. */
function toneOf(tone: object): object {
  const name = JSON.stringify(tone);
  if (!tones.has(name)) tones.set(name, tone);
  return tones.get(name)!;
}
interface TouchEvent { nativeEvent: { pageX: number; pageY: number } }
const yes = () => true;

interface BlockProps<Row> {
  share: RowShare<Row>;
  span: Span;
  block: number;
  top: number;
  /** One letter for each line. */
  marks: string;
  /** The height of each line, when they differ. */
  heights?: string;
}

function BlockView<Row>({ block, share, span, marks, top, heights }: BlockProps<Row>) {
  const first = block * BLOCK;
  const sizes = heights ? heights.split(' ').map(Number) : Array.from(marks, () => share.height);
  const tops = sizes.map((_, at) => sizes.slice(0, at).reduce((sum, size) => sum + size, 0));
  // Kept as a view: React Native drops views that only place others, and every cell would stand beside every other one.
  return (
    <View collapsable={false} style={[styles.row, { top, height: heights ? tops[tops.length - 1] + sizes[sizes.length - 1] : BLOCK * share.height, width: share.layer.track.size }]}>
      {Array.from(marks, (mark, at) => <GridRow key={at} share={share} span={span} line={first + at} top={tops[at]} height={sizes[at]} mark={mark as Mark} />)}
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
  topAt: (block: number) => number;
  heightsAt?: (block: number) => string;
}

export function Blocks<Row>({ share, blocks, mostBlocks, spanAt, marksAt, topAt, heightsAt }: BlocksProps<Row>) {
  const drawn = [];
  for (let block = blocks.first; block < blocks.end; block++) drawn.push(<Block key={slot(block, mostBlocks)} share={share} span={spanAt(block)} block={block} top={topAt(block)} heights={heightsAt?.(block)} marks={marksAt(block)} />);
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
  own: { justifyContent: 'center' },
  inBox: { left: 0 },
  open: { transform: [{ rotate: '90deg' }] },
  valueBar: { position: 'absolute', top: 4, bottom: 4, borderRadius: 3 },
  arrow: { position: 'absolute' },
  arrowSign: { width: 24 },
  firstLine: { alignItems: 'center', justifyContent: 'center' },
  mirrored: { flex: 1, justifyContent: 'center', direction: 'rtl' },
  check: { width: 20, height: 20, borderRadius: 5, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
