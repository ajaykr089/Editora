import { useState, type ReactNode } from 'react';
import { I18nManager, PixelRatio, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import type { ChartLabels } from './labels';
import type { ChartTheme, TextSize } from './theme';

export interface PartProps {
  theme: ChartTheme;
  size: TextSize;
}
const font = (theme: ChartTheme) => (theme.fontFamily ? { fontFamily: theme.fontFamily } : null);

/**
 * On Android, a text that begins right on a pixel may be put one pixel short of its end from right to left, and lose its last
 * letter. A 64th of a pixel aside, it does not begin on one.
 * On an iPhone, a Latin title in an Arabic app would be on the left. 'left' is where lines start, so from right to left it is the right side.
 */
const atStart = () => (!I18nManager.isRTL ? null : Platform.OS === 'ios' ? ({ textAlign: 'left' } as const) : ({ left: 1 / 64 / PixelRatio.get() } as const));

/** Text in the look of the chart. */
export function Words({ theme, size, muted, bold, small = true, lines = 1, style, children, ...rest }: PartProps & { muted?: boolean; bold?: boolean; small?: boolean; lines?: number; style?: object; children?: ReactNode; [prop: string]: unknown }) {
  return (
    <Text {...rest} numberOfLines={lines || undefined} maxFontSizeMultiplier={size.most} style={[{ color: muted ? theme.mutedText : theme.text, fontSize: small ? 11 : 13, lineHeight: small ? 14 : 18, fontWeight: bold ? '600' : '400' }, font(theme), atStart(), style]}>
      {children}
    </Text>
  );
}

/** The frame of a chart, with its title. */
export function Card({ title, subtitle, theme, size, isPlain, style, end, children }: PartProps & { title?: string; subtitle?: string; isPlain: boolean; style?: unknown; end?: ReactNode; children?: ReactNode }) {
  return (
    <View style={[{ gap: 12 }, isPlain ? null : { padding: 16, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius, backgroundColor: theme.background }, style]}>
      {title || subtitle ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            {title ? <Words theme={theme} size={size} bold lines={0} accessibilityRole="header" style={{ fontSize: 17, lineHeight: 23 }}>{title}</Words> : null}
            {subtitle ? <Words theme={theme} size={size} small={false} muted lines={0}>{subtitle}</Words> : null}
          </View>
          {end}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export type Key = 'line' | 'dashed' | 'box' | 'dot' | 'candle';
/** The mark beside a name: as the series looks in the chart. */
export function Mark({ kind, color, other }: { kind: Key; color: string; other?: string }) {
  if (kind === 'candle') return <View style={{ flexDirection: 'row', gap: 2 }}><View style={{ width: 6, height: 10, borderRadius: 1, borderWidth: 1.5, borderColor: color }} /><View style={{ width: 6, height: 10, borderRadius: 1, backgroundColor: other ?? color }} /></View>;
  if (kind === 'line') return <View style={{ width: 12, height: 3, borderRadius: 2, backgroundColor: color }} />;
  if (kind === 'dashed') return <View style={{ width: 12, height: 3, flexDirection: 'row', justifyContent: 'space-between' }}>{[0, 1].map((one) => <View key={one} style={{ width: 5, borderRadius: 2, backgroundColor: color }} />)}</View>;
  return <View style={{ width: 10, height: 10, borderRadius: kind === 'dot' ? 5 : 3, backgroundColor: color }} />;
}

/** Zooming without two fingers. */
export function ZoomButtons({ theme, labels, onZoom }: { theme: ChartTheme; labels: ChartLabels; onZoom: { in?: () => void; out?: () => void } }) {
  const button = (label: string, onPress: (() => void) | undefined, isPlus: boolean) => (
    <Pressable
      onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !onPress }} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={{ width: 36, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: theme.border, opacity: onPress ? 1 : 0.4 }}
    >
      <View style={{ width: 12, height: 2, borderRadius: 1, backgroundColor: theme.text }} />
      {isPlus ? <View style={{ position: 'absolute', width: 2, height: 12, borderRadius: 1, backgroundColor: theme.text }} /> : null}
    </Pressable>
  );
  return <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginBottom: 8 }}>{button(labels.zoomOut, onZoom.out, false)}{button(labels.zoomIn, onZoom.in, true)}</View>;
}

export interface LegendItem {
  key: string;
  name: string;
  color: string;
  mark: Key;
  /** Of candles that fall. */
  other?: string;
  /** Behind the name: the value and share of a slice. */
  note?: string;
  isOff?: boolean;
  isSelected?: boolean;
}
export function Legend({ items, onPress, isSwitch, theme, size }: PartProps & { items: LegendItem[]; onPress?: (key: string) => void; isSwitch: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2 }}>
      {items.map(({ key, name, color, mark, other, note, isOff, isSelected }) => (
        <Pressable
          key={key}
          disabled={!onPress}
          onPress={() => onPress?.(key)}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole={!onPress ? 'text' : isSwitch ? 'switch' : 'button'}
          accessibilityLabel={note ? `${name}, ${note}` : name}
          accessibilityState={!onPress ? undefined : isSwitch ? { checked: !isOff } : { selected: !!isSelected }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, maxWidth: '100%', opacity: isOff ? 0.45 : 1 }}
        >
          <Mark kind={mark} color={color} other={other} />
          <Words theme={theme} size={size} small={false} bold={isSelected} muted={!isSelected} style={{ flexShrink: 1, textDecorationLine: isOff ? 'line-through' : 'none' }}>{name}</Words>
          {note ? <Words theme={theme} size={size} small={false}>{note}</Words> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Beside the point it is about, on the side that has more room. It never lies on the point itself when there is room. */
export function Tooltip({ x, y, from, to, height, theme, children }: { x: number; y: number; from: number; to: number; height: number; theme: ChartTheme; children: ReactNode }) {
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const isRight = x - from < (to - from) / 2;
  const width = box?.width ?? 0;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent: { layout } }) => setBox((old) => (old && Math.abs(old.width - layout.width) < 1 && Math.abs(old.height - layout.height) < 1 ? old : { width: layout.width, height: layout.height }))}
      style={{
        position: 'absolute', top: Math.max(0, Math.min(y - (box?.height ?? 0) / 2, height - (box?.height ?? 0))), left: Math.max(from, Math.min(isRight ? x + 12 : x - 12 - width, to - width)),
        maxWidth: Math.max(80, (to - from) * 0.75), opacity: box ? 1 : 0, paddingVertical: 8, paddingHorizontal: 10, gap: 4, borderRadius: 8, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.background,
        shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
      }}
    >
      {children}
    </View>
  );
}

export function Table({ head, rows, theme, size, label }: PartProps & { head: string[]; rows: string[][]; label: string }) {
  const line = { borderBottomWidth: 1, borderColor: theme.grid } as const;
  // Few columns share the width; many scroll.
  const isWide = head.length > 4;
  const cell = (column: number) => (isWide ? { width: column ? 90 * size.scale : 110 * size.scale } : { flex: column ? 1 : 1.3 });
  const row = (cells: string[], key: string | number, isHead: boolean) => (
    // One stop for a screen reader: the label, then each series with its value.
    <View key={key} accessible accessibilityLabel={isHead ? cells.join(', ') : [cells[0], ...cells.slice(1).map((text, index) => (head.length > 2 ? `${head[index + 1]}: ${text}` : text))].join(', ')} style={[{ flexDirection: 'row', gap: 8, paddingVertical: 7 }, line]}>
      {cells.map((text, column) => (
        <View key={column} style={[cell(column), { alignItems: column ? 'flex-end' : 'flex-start' }]}>
          <Words theme={theme} size={size} small={false} bold={isHead} muted={isHead} lines={2} style={column ? { fontVariant: ['tabular-nums'], textAlign: 'right' } : undefined}>{text}</Words>
        </View>
      ))}
    </View>
  );
  const table = (
    <View accessibilityLabel={label}>
      {row(head, 'head', true)}
      {rows.map((cells, index) => row(cells, index, false))}
    </View>
  );
  return isWide ? <ScrollView horizontal>{table}</ScrollView> : table;
}
