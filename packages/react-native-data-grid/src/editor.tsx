import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, I18nManager, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { isOwn, sideOf, type Layer } from './cells';
import type { Span } from './geometry';
import type { DataGridLabels } from './labels';
import { Cross } from './marks';
import type { Look } from './theme';
import type { CellRange, CellsState, Editing } from './useCells';
import type { GridColumn } from './useDataGrid';

/** Which corner of the range is pulled. */
export type Corner = 'from' | 'to';
interface TouchEvent { nativeEvent: { pageX: number; pageY: number } }
export interface GripActions {
  start: (corner: Corner, x: number, y: number) => void;
  move: (x: number, y: number) => void;
  end: () => void;
}

const LINES = '\n'.repeat(100);
/**
 * On Android a scroller takes the finger as soon as it moves, unless it was told not to, and JavaScript may be too busy to do
 * that in time. A text field that can scroll tells it at the first touch, without JavaScript. This one is never seen.
 */
const Brake = memo(function Brake() {
  return <TextInput editable={false} multiline value={LINES} caretHidden contextMenuHidden importantForAutofill="no" accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.whole, { padding: 0, opacity: 0 }]} />;
});

const yes = () => true;
const no = () => false;
/** Points around a handle that take the finger. */
const REACH = 40;
const DOT = 14;

const Grip = memo(function Grip({ corner, left, top, actions, testID }: { corner: Corner; left: number; top: number; actions: GripActions; testID?: string }) {
  return (
    <View
      testID={testID}
      collapsable={false}
      // A scroller must not take the finger away.
      onStartShouldSetResponder={yes}
      onResponderTerminationRequest={no}
      onResponderGrant={({ nativeEvent: { pageX, pageY } }: TouchEvent) => {
        actions.start(corner, pageX, pageY);
        return true;
      }}
      onResponderMove={({ nativeEvent: { pageX, pageY } }: TouchEvent) => actions.move(pageX, pageY)}
      onResponderRelease={actions.end}
      onResponderTerminate={actions.end}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.grip, { left: left - REACH / 2, top: top - REACH / 2 }]}
    >
      {Platform.OS === 'android' && <Brake />}
    </View>
  );
});

interface RangeProps<Row> {
  layer: Layer<Row>;
  columns: readonly GridColumn<Row>[];
  range: CellRange;
  active: { row: number; column: string };
  /** Rows that are drawn. A view as tall as all of them could be too large for the phone. */
  rows: Span;
  /** Where a row begins and ends. */
  topOf: (row: number) => number;
  bottomOf: (row: number) => number;
  /** Width of a cell that takes several columns, and its left side. */
  wideOf: (row: number, column: string) => { left: number; width: number } | undefined;
  look: Look;
  rtl: boolean;
  grips: GripActions;
  /** The range when a finger took a handle. */
  held: CellRange | null;
  testID?: string;
}

/** Points a handle stays inside of its part of the grid, or it would be cut off. */
const inside = (value: number, most: number) => Math.max(6, Math.min(most - 7, value));

/**
 * What the finger takes. While one is held they stay where they were: a view that goes away, or to another part of the grid,
 * loses its finger.
 */
export function Grips<Row>({ layer, columns, range, topOf, bottomOf, rtl, grips, testID }: Pick<RangeProps<Row>, 'layer' | 'columns' | 'range' | 'topOf' | 'bottomOf' | 'rtl' | 'grips' | 'testID'>) {
  const at = (place: number) => layer.items.find(({ column }) => column.id === columns[place]?.id);
  const [first, last] = [at(range.left), at(range.right)];
  return (
    <>
      {first && <Grip key="from" corner="from" left={inside(first.left + (rtl ? first.width : 0), layer.track.size)} top={Math.max(6, topOf(range.top))} actions={grips} testID={testID && `${testID}-grip-from`} />}
      {last && <Grip key="to" corner="to" left={inside(last.left + (rtl ? 0 : last.width), layer.track.size)} top={bottomOf(range.bottom) - 6} actions={grips} testID={testID && `${testID}-grip-to`} />}
    </>
  );
}

/** The selected cells of one part of the grid: a tint, a line around it, and a handle at two corners. */
export function RangeView<Row>({ layer, columns, range, active, rows, topOf, bottomOf, wideOf, look: { colors }, rtl, grips, held, testID }: RangeProps<Row>) {
  const taken = <Grips layer={layer} columns={columns} range={held ?? range} topOf={topOf} bottomOf={bottomOf} rtl={rtl} grips={grips} testID={testID} />;
  const { top, bottom, left, right } = range;
  const at = new Map(columns.map(({ id }, index) => [id, index]));
  const mine = layer.items.filter(({ column }) => { const place = at.get(column.id); return !isOwn(column.id) && place !== undefined && place >= left && place <= right; });
  if (!mine.length || bottom < rows.first || top >= rows.end) return taken;
  // One cell may be wider than its column.
  const wide = top === bottom && left === right ? wideOf(top, mine[0].column.id) : undefined;
  const from = wide ? wide.left : Math.min(...mine.map((each) => each.left));
  const to = wide ? wide.left + wide.width : Math.max(...mine.map((each) => each.left + each.width));
  const has = (place: number) => mine.some(({ column }) => at.get(column.id) === place);
  // The first column is at the right side from right to left.
  const [atLeft, atRight] = rtl ? [has(right), has(left)] : [has(left), has(right)];
  const [begin, end] = [Math.max(top, rows.first), Math.min(bottom + 1, rows.end)];
  const one = top === bottom && left === right;
  const chosen = one ? undefined : mine.find(({ column }) => column.id === active.column);
  const edge = (on: boolean) => (on ? 2 : 0);
  const x = (place: 'first' | 'last') => ((place === 'first') === rtl ? to : from);
  const dot = (left: number, y: number) => <View style={[styles.free, styles.dot, { left: inside(left, layer.track.size) - DOT / 2, top: y - DOT / 2, backgroundColor: colors.primary, borderColor: colors.background }]} />;
  return (
    <>
      <View style={[styles.free, { left: from, width: to - from - 1, top: topOf(begin), height: bottomOf(end - 1) - topOf(begin) - 1 }]} testID={testID && `${testID}-range`}>
        {!one && <View style={[styles.whole, { backgroundColor: colors.primary, opacity: 0.14 }]} />}
        <View style={[styles.whole, { borderColor: colors.primary, borderTopWidth: edge(begin === top), borderBottomWidth: edge(end === bottom + 1), borderLeftWidth: edge(atLeft), borderRightWidth: edge(atRight) }]} />
      </View>
      {chosen && active.row >= begin && active.row < end && <View style={[styles.free, { left: chosen.left, width: chosen.width - 1, top: topOf(active.row), height: bottomOf(active.row) - topOf(active.row) - 1, borderWidth: 2, borderColor: colors.primary }]} />}
      {has(left) && begin === top && dot(x('first'), Math.max(6, topOf(top)))}
      {has(right) && end === bottom + 1 && dot(x('last'), bottomOf(bottom) - 6)}
      {taken}
    </>
  );
}

interface EditorProps<Row> {
  cells: CellsState;
  editing: Editing;
  column: GridColumn<Row>;
  box: { left: number; top: number; width: number; height: number };
  /** Lines of a long text, where they are in the row. */
  lines?: { lineHeight: number; paddingTop: number };
  look: Look;
  rtl: boolean;
  testID?: string;
}

/** One field for all cells: it moves to the next cell, and the keyboard stays. */
export function Editor<Row>({ cells, editing, column, box, lines, look: { dark, colors, font, fontSize }, rtl, testID }: EditorProps<Row>) {
  const [field, setField] = useState({ turn: editing.turn, text: editing.text });
  if (field.turn !== editing.turn) setField({ turn: editing.turn, text: editing.text });
  const { source, title, align } = column;
  // A field of one line would lose the breaks.
  const several = editing.text.includes('\n') || !!source.input?.multiline;
  const change = (text: string) => {
    // Tab on a keyboard arrives as a letter on iOS.
    if (text.includes('\t') && !field.text.includes('\t')) return void cells.commit('next');
    cells.draft.current = text;
    setField({ turn: editing.turn, text });
  };
  return (
    <TextInput
      autoFocus
      keyboardAppearance={dark ? 'dark' : 'light'}
      selectionColor={colors.primaryText}
      cursorColor={colors.primaryText}
      autoCorrect={source.type === 'number' ? false : undefined}
      keyboardType={source.type === 'number' ? (Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric') : undefined}
      returnKeyType={several ? undefined : 'next'}
      submitBehavior={several ? undefined : 'submit'}
      {...source.input}
      multiline={several || !!source.wrap}
      testID={testID && `${testID}-editor`}
      value={field.turn === editing.turn ? field.text : editing.text}
      onChangeText={change}
      onSubmitEditing={() => void cells.commit('down')}
      onBlur={() => void cells.commit(undefined, true)}
      onKeyPress={({ nativeEvent }: { nativeEvent: { key: string } }) => { if (nativeEvent.key === 'Escape') cells.cancel(); }}
      accessibilityLabel={editing.error ? `${title}, ${editing.error}` : title}
      style={[styles.editor, box, (several || !!source.wrap) && { height: undefined, minHeight: box.height, maxHeight: Math.max(box.height, Math.min(box.height * 3, 300)) }, { fontSize, color: colors.text, backgroundColor: colors.background, borderColor: editing.error ? colors.dangerText : colors.primary, textAlign: sideOf(align, rtl), ...font }, lines && { lineHeight: lines.lineHeight, paddingTop: Math.max(0, lines.paddingTop - 1), paddingBottom: Math.max(0, lines.paddingTop - 2), textAlignVertical: 'top' }]}
    />
  );
}

/** What went wrong, or was done, above the end of the rows. */
export function NoticeBar({ cells, look: { colors, radius, bold, font }, labels, bottom, error }: { cells: CellsState; look: Look; labels: DataGridLabels; bottom: number; error?: string }) {
  const { notice: told } = cells;
  const notice = useMemo(() => (error ? { text: error, bad: true, retry: undefined } : told), [error, told]);
  const { dismiss } = cells;
  const text = notice?.text;
  const stays = !!error || !!notice?.retry;
  useEffect(() => {
    if (!text) return undefined;
    // iOS does not read a text that appears.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility?.(text);
    if (stays) return undefined;
    const timer = setTimeout(dismiss, notice?.bad ? 7000 : 2500);
    return () => clearTimeout(timer);
  }, [dismiss, notice, stays, text]);
  if (!notice) return null;
  const button = (label: string, run: () => void, child: ReactNode) => <Pressable onPress={run} accessibilityRole="button" accessibilityLabel={label} style={styles.touch}>{child}</Pressable>;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { bottom: bottom + 8, backgroundColor: colors.raised, borderColor: notice.bad ? colors.dangerText : colors.fieldBorder, borderRadius: radius, direction: I18nManager.isRTL ? 'rtl' : 'ltr' }]}>
      <Text style={[styles.words, { color: notice.bad ? colors.dangerText : colors.text, ...font }]}>{notice.text}</Text>
      {notice.retry && button(labels.retry, notice.retry, <Text style={{ color: colors.primaryText, fontSize: 15, ...bold }}>{labels.retry}</Text>)}
      {!error && button(labels.close, dismiss, <Cross color={colors.mutedText} size={14} />)}
    </View>
  );
}

/** Lines of this many dots, and the caret in the middle of them. */
const SIDE = 60;
const DOTS = Array.from({ length: SIDE }, () => '.'.repeat(SIDE - 1)).join('\n');
const CENTER = (SIDE * SIDE) / 2 + SIDE / 2;

/**
 * React Native tells an app about the keys of a keyboard only while a text field has the focus, and never about arrows. So this
 * field nobody sees has the focus while a cell is selected, and an arrow is where its caret went.
 */
export function Keys({ cells, testID }: { cells: CellsState; testID?: string }) {
  const caret = useRef({ start: CENTER, end: CENTER });
  const [place, setPlace] = useState<{ start: number; end: number } | undefined>({ start: CENTER, end: CENTER });
  const [round, setRound] = useState(0);
  // Only once: a position that is given again and again fights with fast keys.
  useEffect(() => setPlace(undefined), [round]);
  const center = () => {
    caret.current = { start: CENTER, end: CENTER };
    setPlace({ start: CENTER, end: CENTER });
    setRound((count) => count + 1);
  };
  const moved = ({ nativeEvent: { selection: next } }: { nativeEvent: { selection: { start: number; end: number } } }) => {
    const old = caret.current;
    if (next.start === old.start && next.end === old.end) return;
    caret.current = next;
    const extend = next.start !== next.end;
    const was = old.start === old.end ? old.start : next.start === old.start ? old.end : old.start;
    const is = !extend ? next.start : next.start === old.start ? next.end : next.end === old.end ? next.start : next.end;
    const lines = Math.floor(is / SIDE) - Math.floor(was / SIDE);
    const letters = (is % SIDE) - (was % SIDE);
    // One key is one step. Anything else is the field itself, setting the caret.
    if (Math.abs(lines) + Math.abs(letters) === 1) cells.move(lines, I18nManager.isRTL ? -letters : letters, extend);
    const near = (at: number) => at % SIDE < 8 || at % SIDE > SIDE - 9 || at < SIDE * 8 || at > SIDE * (SIDE - 8);
    // Nothing of the field stays marked: copying would copy its dots.
    if (extend || near(is)) center();
  };
  const typed = (text: string) => {
    const { start, end } = caret.current;
    const added = text.slice(start, text.length - (DOTS.length - end));
    setRound((count) => count + 1);
    caret.current = { start: CENTER, end: CENTER };
    setPlace({ start: CENTER, end: CENTER });
    if (text.length === DOTS.length - 1 && !added) return cells.clear();
    if (added === '\n' || added === '\r') return cells.edit();
    if (added === '\t') return cells.move(0, 1);
    if (added.length > 2 && text.length >= DOTS.length) return void cells.pasteText(added);
    if (added.trim()) cells.edit(added);
  };
  return (
    <TextInput
      // Another field instead of a corrected one: iOS would keep its own steps to undo.
      autoFocus
      multiline
      showSoftInputOnFocus={false}
      caretHidden
      contextMenuHidden
      autoCorrect={false}
      autoCapitalize="none"
      autoComplete="off"
      spellCheck={false}
      importantForAutofill="no"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID={testID && `${testID}-keys`}
      value={DOTS}
      selection={place}
      onSelectionChange={moved}
      onChangeText={typed}
      style={styles.keys}
    />
  );
}

const styles = StyleSheet.create({
  whole: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  free: { position: 'absolute', pointerEvents: 'none' },
  grip: { position: 'absolute', width: REACH, height: REACH, alignItems: 'center', justifyContent: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2 },
  editor: { position: 'absolute', borderWidth: 2, paddingHorizontal: 8, paddingVertical: 0, textAlignVertical: 'center', includeFontPadding: false },
  notice: { position: 'absolute', left: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 46, borderWidth: 1, paddingStart: 12, zIndex: 3 },
  words: { flex: 1, fontSize: 15, paddingVertical: 10 },
  touch: { minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  keys: { position: 'absolute', left: 0, top: 0, width: 200, height: 200, opacity: 0, fontSize: 1, padding: 0, pointerEvents: 'none' },
});
