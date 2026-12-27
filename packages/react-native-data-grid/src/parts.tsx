// What stands on top of the rows: titles of groups, open details and merged cells. And what measures long texts, unseen.
import { forwardRef, memo, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, I18nManager, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { CheckBox, tallOf, type Layer, type Placed } from './cells';
import { fill, type DataGridLabels } from './labels';
import { Chevron } from './marks';
import type { Look } from './theme';
import type { GridGroup } from './useDataGrid';
import type { RowKey } from './types';

interface GroupTitleProps {
  group: GridGroup;
  /** Title of the column. */
  title: string;
  open: boolean;
  top: number;
  height: number;
  width: number;
  /** Width of the checkbox before it, or 0. */
  check: number;
  selected: 'all' | 'some' | 'none';
  look: Look;
  labels: DataGridLabels;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  /** It stays at the top while its rows go by. The phone moves it by itself there, so a press cannot be measured the usual way. */
  still?: boolean;
  testID?: string;
}

const SLIP = 12;
/** A button that the phone moves by itself: `Pressable` would look for it where it was drawn. */
export function Still({ onPress, ...props }: { onPress: () => void } & Record<string, unknown>) {
  const from = useRef({ x: 0, y: 0 });
  return (
    <View
      {...props}
      collapsable={false}
      onStartShouldSetResponder={() => true}
      onResponderGrant={({ nativeEvent: { pageX, pageY } }: Touched) => void (from.current = { x: pageX, y: pageY })}
      onResponderRelease={({ nativeEvent: { pageX, pageY } }: Touched) => { if (Math.abs(pageX - from.current.x) + Math.abs(pageY - from.current.y) <= SLIP) onPress(); }}
    />
  );
}
interface Touched { nativeEvent: { pageX: number; pageY: number } }

/** The name of a group, in place while the columns move sideways. */
export const GroupTitle = memo(function GroupTitle({ group: { id, text, depth, count }, title, open, top, height, width, check, selected, look, labels, onToggle, onSelect, still, testID }: GroupTitleProps) {
  const Press = still ? Still : Pressable;
  const { colors } = look;
  const rtl = I18nManager.isRTL;
  const name = text || labels.noValue;
  return (
    <View style={[styles.free, { top, height: height - 1, [rtl ? 'right' : 'left']: 0, width: width + check, flexDirection: 'row', direction: rtl ? 'rtl' : 'ltr', backgroundColor: colors.surface }]}>
      {check > 0 && (
        <Press onPress={() => onSelect(id)} accessibilityRole="checkbox" accessibilityState={{ checked: selected === 'all' ? true : selected === 'some' ? 'mixed' : false }} accessibilityLabel={fill(labels.selectRow, { row: name })} style={[styles.center, { width: check }]}>
          <CheckBox look={look} on={selected === 'all'} some={selected === 'some'} />
        </Press>
      )}
      <Press
        onPress={() => onToggle(id)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={fill(labels.group, { column: title, value: name, count })}
        testID={testID}
        style={[styles.group, { paddingStart: 8 + Math.min(depth * 14, width / 3) }]}
      >
        <View style={open && styles.open}><Chevron color={colors.mutedText} left={rtl && !open} size={14} /></View>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontSize: look.fontSize, ...look.bold }]}>{name}</Text>
        <Text style={{ color: colors.mutedText, fontSize: look.fontSize - 1, ...look.font }}>{count}</Text>
      </Press>
    </View>
  );
});

interface DetailProps {
  id: RowKey;
  top: number;
  width: number;
  /** A fixed one, or it is measured. */
  height?: number;
  look: Look;
  onHeight: (id: RowKey, height: number) => void;
  testID?: string;
  children: ReactNode;
}

/** What the app shows below a row, as wide as the screen. */
export const Detail = ({ id, top, width, height, look: { colors }, onHeight, testID, children }: DetailProps) => (
  <View
    collapsable={false}
    testID={testID}
    onLayout={height === undefined ? ({ nativeEvent: { layout } }: LayoutChangeEvent) => onHeight(id, layout.height) : undefined}
    style={[styles.free, styles.detail, { top, left: 0, width, height, direction: I18nManager.isRTL ? 'rtl' : 'ltr', backgroundColor: colors.background, borderColor: colors.border }]}
  >
    {children}
  </View>
);

export interface Tile<Row> {
  key: string;
  placed: Placed<Row>;
  left: number;
  width: number;
  top: number;
  height: number;
  /** Of the first row, which its text belongs to. */
  row: Row;
  index: number;
  rowHeight: number;
  color: string;
}

/** Cells drawn as one. They lie over the rows, which still take the touches and speak to screen readers. */
export function Tiles<Row>({ tiles, sunk, tall }: { tiles: readonly Tile<Row>[]; sunk: Animated.Value; tall: boolean }) {
  return (
    <>
      {tiles.map(({ key, placed, left, width, top, height, row, index, rowHeight, color }) => {
        const { column, text, tallText, paint } = placed;
        const room = height - rowHeight;
        const painted = paint?.(row)?.style;
        // The text stays in sight while any part of the cell is.
        const stay = room > 0 ? { transform: [{ translateY: sunk.interpolate({ inputRange: [top, top + room], outputRange: [0, room], extrapolate: 'clamp' }) }] } : undefined;
        return (
          <View key={key} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.tile, { left, top, width: width - 1, height: height - 1, backgroundColor: color }, painted?.backgroundColor ? { backgroundColor: painted.backgroundColor } : undefined]}>
            <Animated.View style={stay}>
              {column.source.renderCell ? (
                <View style={[styles.middle, { height: rowHeight - 1 }, I18nManager.isRTL && styles.mirrored]}>{column.source.renderCell(row, index)}</View>
              ) : (
                <Text numberOfLines={1} style={[tall ? tallText : text, painted, column.source.cellStyle?.(row), styles.still, { width: width - 1 }, tallOf(rowHeight)]}>{column.text(row)}</Text>
              )}
            </Animated.View>
          </View>
        );
      })}
    </>
  );
}

export interface Asked<Row> {
  key: RowKey;
  row: Row;
  index: number;
}
export interface Measured<Row> extends Asked<Row> {
  height: number;
  by: string;
}
export interface MeasurerHandle<Row> {
  ask: (rows: readonly Asked<Row>[], by: string) => void;
}

/** Writes long texts where nobody sees them, to learn how tall they are. */
export const Measurer = forwardRef(function Measurer({ items, done }: { items: Layer<any>['items']; done: (rows: readonly Measured<any>[]) => void }, handle: Ref<MeasurerHandle<any>>) {
  const [work, setWork] = useState<{ rows: readonly Asked<any>[]; by: string }>({ rows: [], by: '' });
  const seen = useRef(new Map<string, number>()).current;
  const busy = useRef(work);
  busy.current = work;
  useImperativeHandle(handle, () => ({
    ask: (rows, by) => {
      const now = busy.current;
      if (now.rows.length && now.by === by && now.rows.every((old) => rows.some(({ row, key }) => old.key === key && old.row === row))) return;
      if (!rows.length && !now.rows.length) return;
      seen.clear();
      setWork((busy.current = { rows, by }));
    },
  }));
  const tell = (name: string, height: number) => {
    const { rows, by } = busy.current;
    seen.set(name, height);
    if (seen.size < rows.length * items.length) return;
    const result = rows.map((each) => ({ ...each, by, height: Math.max(...items.map(({ column }) => seen.get(`${each.key}/${column.id}`) ?? 0)) }));
    seen.clear();
    setWork((busy.current = { rows: [], by }));
    done(result);
  };
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.unseen}>
      {work.rows.map(({ key, row, index }) => items.map(({ column, width, tallText }) => {
        const name = `${key}/${column.id}`;
        const { source } = column;
        const told = ({ nativeEvent: { layout } }: LayoutChangeEvent) => tell(name, layout.height);
        // Another key for another row object: the same height would not be told again.
        const id = `${work.by}/${name}`;
        return source.renderCell
          ? <View key={id} onLayout={told} style={[{ width: width - 1 }, I18nManager.isRTL && styles.mirrored]}>{source.renderCell(row, index)}</View>
          : <Text key={id} onLayout={told} numberOfLines={typeof source.wrap === 'number' ? source.wrap : undefined} style={[tallText, styles.still, { width: width - 1 }]}>{column.text(row)}</Text>;
      }))}
    </View>
  );
}) as <Row>(props: { items: Layer<Row>['items']; done: (rows: readonly Measured<Row>[]) => void; ref?: Ref<MeasurerHandle<Row>> }) => ReactNode;

const styles = StyleSheet.create({
  free: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  middle: { justifyContent: 'center' },
  mirrored: { direction: 'rtl' },
  group: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingEnd: 8 },
  open: { transform: [{ rotate: '90deg' }] },
  name: { flexShrink: 1 },
  detail: { borderBottomWidth: 1, overflow: 'hidden' },
  tile: { position: 'absolute', overflow: 'hidden', pointerEvents: 'none' },
  still: { position: 'relative', left: 0 },
  // Without a height: texts cannot be taller than a parent that has one.
  unseen: { position: 'absolute', left: 0, top: 0, opacity: 0, pointerEvents: 'none' },
});
