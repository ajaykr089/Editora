import { memo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CHECK, CheckBox, isOwn, middleOf, sideOf, type Layer, type Placed } from './cells';
import type { Span } from './geometry';
import { fill, type DataGridLabels } from './labels';
import { Arrow, Funnel } from './marks';
import type { Look } from './theme';

export interface TitleActions {
  press: (id: string) => void;
  hold: (id: string) => void;
  checkAll: () => void;
  resizeStart: (id: string) => void;
  resizeMove: (by: number) => void;
  /** `false`: given up. */
  resizeEnd: (by: number | false) => void;
}

interface Event { nativeEvent: { pageX: number; pageY: number } }

/** Milliseconds a finger rests on a title until its menu opens. */
const HOLD = 450;
const yes = () => true;
const no = () => false;

interface TitleProps<Row> {
  placed: Placed<Row>;
  height: number;
  look: Look;
  rtl: boolean;
  labels: DataGridLabels;
  actions: TitleActions;
  sorted?: 'up' | 'down';
  /** 1 for the first of several columns sorted by. */
  place?: number;
  filtered: boolean;
  sortable: boolean;
  menu: boolean;
  /** The side that is pulled. */
  grip: 'left' | 'right';
  checked?: 'all' | 'some' | 'none';
}

function TitleView<Row>({ placed: { column, left, width }, height, look, rtl, labels, actions, sorted, place, filtered, sortable, menu, grip, checked }: TitleProps<Row>) {
  const { colors } = look;
  const box = { position: 'absolute', top: 0, left, width, height };
  const pulled = useRef(0);
  const start = useRef({ x: 0, y: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined, open: false });
  const { id, title, source } = column;
  const near = ({ nativeEvent: { pageX, pageY } }: Event) => Math.abs(pageX - start.current.x) + Math.abs(pageY - start.current.y) <= 12;
  if (id === CHECK) {
    if (!checked) return null;
    return (
      <View
        style={[box, styles.center]}
        accessible
        accessibilityRole="checkbox"
        accessibilityState={{ checked: checked === 'all' ? true : checked === 'some' ? 'mixed' : false }}
        accessibilityLabel={labels.selectAll}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={actions.checkAll}
        onStartShouldSetResponder={yes}
        onResponderGrant={({ nativeEvent: { pageX, pageY } }: Event) => {
          start.current = { ...start.current, x: pageX, y: pageY };
        }}
        onResponderRelease={(event: Event) => near(event) && actions.checkAll()}
      >
        <CheckBox look={look} on={checked === 'all'} some={checked === 'some'} />
      </View>
    );
  }
  if (isOwn(id)) return null;
  const press = () => (sortable ? actions.press(id) : menu && actions.hold(id));
  const stop = () => clearTimeout(start.current.timer);
  const active = sortable || menu;
  const said = [sorted ? fill(sorted === 'up' ? labels.sortedAscending : labels.sortedDescending, { column: title }) : title, filtered && labels.filtered].filter(Boolean).join(', ');
  const side = sideOf(column.align, rtl);
  const small = look.fontSize - 1;
  return (
    <View style={box}>
      <View
        style={[styles.title, { flexDirection: rtl ? 'row-reverse' : 'row', justifyContent: side === 'center' ? 'center' : (side === 'right') === rtl ? 'flex-start' : 'flex-end' }]}
        accessible
        accessibilityRole={active ? 'button' : 'header'}
        accessibilityLabel={said}
        accessibilityActions={[...(active ? [{ name: 'activate' }] : []), ...(menu ? [{ name: 'menu', label: fill(labels.columnMenu, { column: title }) }] : [])]}
        onAccessibilityAction={({ nativeEvent }) => (nativeEvent.actionName === 'menu' ? actions.hold(id) : press())}
        {...(active && {
          onStartShouldSetResponder: yes,
          onResponderGrant: ({ nativeEvent: { pageX, pageY } }: Event) => {
            stop();
            start.current = { x: pageX, y: pageY, open: true, timer: menu ? setTimeout(() => { start.current.open = false; actions.hold(id); }, HOLD) : undefined };
          },
          onResponderMove: (event: Event) => {
            if (near(event)) return;
            start.current.open = false;
            stop();
          },
          onResponderRelease: (event: Event) => {
            stop();
            // A quick swipe may end without a single move.
            if (start.current.open && near(event)) press();
          },
          onResponderTerminate: stop,
        })}
      >
        <Text numberOfLines={1} style={[styles.name, { fontSize: small, color: colors.mutedText, includeFontPadding: false, ...look.bold, ...(sorted && { color: colors.primaryText }) }]}>
          {title}
        </Text>
        {sorted && <Arrow color={colors.primaryText} down={sorted === 'down'} />}
        {sorted && place && <Text style={{ fontSize: 10, color: colors.primaryText, ...look.bold }}>{place}</Text>}
        {filtered && <Funnel color={colors.primaryText} />}
      </View>
      {source.resizable !== false && (
        <View
          style={[styles.grip, { [grip]: 0 }]}
          testID={`resize-${id}`}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          onStartShouldSetResponder={yes}
          onResponderTerminationRequest={no}
          onResponderGrant={({ nativeEvent: { pageX } }: Event) => {
            start.current.x = pageX;
            pulled.current = 0;
            actions.resizeStart(id);
          }}
          onResponderMove={({ nativeEvent: { pageX } }: Event) => {
            pulled.current = pageX - start.current.x;
            actions.resizeMove(pulled.current);
          }}
          onResponderRelease={() => {
            const by = pulled.current;
            // A tap at the edge is meant for the title.
            actions.resizeEnd(Math.abs(by) > 3 ? by : false);
            if (Math.abs(by) <= 3 && active) press();
          }}
          onResponderTerminate={() => actions.resizeEnd(false)}
        >
          <View style={[styles.gripBar, { [grip]: 3, backgroundColor: colors.fieldBorder }]} />
        </View>
      )}
    </View>
  );
}
export const Title = memo(TitleView) as typeof TitleView;

/** One line of texts that stays above or below the rows: the totals. */
export function Texts<Row>({ layer, span, height, fontScale, look, textAt }: { layer: Layer<Row>; span: Span; height: number; fontScale: number; look: Look; textAt: (id: string) => string }) {
  return (
    <>
      {layer.items.slice(span.first, span.end).map(({ column, left, width, text }) => {
        const words = isOwn(column.id) ? '' : textAt(column.id);
        return words ? <Text key={column.id} numberOfLines={1} accessibilityLabel={`${column.title}, ${words}`} style={[text, look.bold, { left, width: width - 1, height, ...middleOf(height, look.fontSize, fontScale) }]}>{words}</Text> : null;
      })}
    </>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, alignItems: 'center', gap: 5, paddingHorizontal: 10, overflow: 'hidden' },
  name: { flexShrink: 1 },
  grip: { position: 'absolute', top: 0, bottom: 0, width: 22, justifyContent: 'center' },
  gripBar: { position: 'absolute', width: 3, height: 16, borderRadius: 2, opacity: 0.6 },
});
