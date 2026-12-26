import { useMemo, useState, type ReactNode } from 'react';
import { I18nManager, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import type { PlotProps } from './cartesian';
import type { Slice } from './data';
import { useMotion, type Frame } from './motion';
import { Tooltip, Words } from './parts';
import { niceStep } from './scale';
import { polygonPath, radarPoint, slicePath } from './shapes';
import { readable, Surface } from './surface';

const NOTHING = () => undefined;
const FULL = Math.PI * 2;
const COVER = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' } as const;

/** The width that is there. */
function useRoom(reader: ReturnType<typeof readable>): [number, (children: ReactNode, height: number) => ReactNode] {
  const [room, setRoom] = useState(0);
  return [
    room,
    (children, height) => (
      <View {...reader} style={{ height, direction: 'ltr' }} onLayout={({ nativeEvent }) => setRoom(Math.floor(nativeEvent.layout.width))}>
        {room > 0 ? children : null}
      </View>
    ),
  ];
}

export interface PieProps extends PlotProps {
  slices: (Slice & { color: string })[];
  total: number;
  isDonut: boolean;
  center: ReactNode;
}
export function Pie({ slices, total, isDonut, center, id, height = 220, theme, isAnimated, isInteractive, selected, onSelect, onStep, tooltip, label, value, testID }: PieProps) {
  const [room, draw] = useRoom(readable(isInteractive, label, value, onStep));
  const target = useMemo<Frame>(
    () => ({ id, min: 0, max: 1, isHeavy: false, values: new Map([['', new Map(slices.map((slice) => [String(slice.index), slice.value]))]]) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id]
  );
  const { frame, isFirst } = useMotion(target, isAnimated);
  const size = Math.min(room, height);
  const middle = size / 2;
  // The chosen part moves out a little, which needs room.
  const outer = Math.max(1, middle - 7);
  const inner = isDonut ? outer * 0.64 : 0;
  const values = slices.map((slice) => frame.values.get('')?.get(String(slice.index)) ?? 0);
  // At first the circle closes; later the parts share all of it at any time.
  const whole = isFirst ? total : values.reduce((sum, one) => sum + one, 0);
  const isRTL = I18nManager.isRTL;
  let angle = 0;
  const parts = slices.map((slice, index) => {
    const sweep = whole > 0 ? (values[index] / whole) * FULL : 0;
    // The other way round from right to left.
    const start = isRTL ? FULL - angle - sweep : angle;
    angle += sweep;
    return { ...slice, start, sweep, middle: start + sweep / 2 };
  });
  const left = (room - size) / 2;
  const top = (height - size) / 2;
  const chosen = selected ? parts[selected.index] : undefined;
  const pick = (x: number, y: number) => {
    const [dx, dy] = [x - left - middle, y - top - middle];
    const far = Math.hypot(dx, dy);
    // A little more than the ring can be touched, and all of a pie.
    if (far > outer + 14 || far < inner - 14) return onSelect(-1, undefined, true);
    const turn = (Math.atan2(dx, -dy) + FULL) % FULL;
    const index = parts.findIndex(({ start, sweep }) => sweep > 0 && turn >= start && turn < start + sweep);
    onSelect(index, undefined, true);
  };
  return draw(
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left, top }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {total > 0 ? null : <Circle cx={middle} cy={middle} r={isDonut ? (outer + inner) / 2 : outer} fill={isDonut ? 'none' : theme.grid} stroke={isDonut ? theme.grid : 'none'} strokeWidth={isDonut ? outer - inner : 0} />}
          {parts.map((part, index) => {
            const isChosen = chosen === part;
            const isWhole = part.sweep > FULL - 1e-4;
            const move = isChosen && !isWhole ? 4 : 0;
            return (
              <Path
                key={part.index}
                d={slicePath(middle, inner, outer, part.start, part.sweep)}
                fill={part.color}
                fillRule="evenodd"
                fillOpacity={chosen && !isChosen ? 0.45 : 1}
                // The gap between parts has the color behind them.
                stroke={theme.background}
                strokeWidth={isWhole ? 0 : 2}
                strokeLinejoin="round"
                transform={`translate(${Math.sin(part.middle) * move} ${-Math.cos(part.middle) * move})`}
                testID={testID ? `${testID}-slice-${index}` : undefined}
              />
            );
          })}
        </Svg>
      </View>
      {isDonut ? <View pointerEvents="none" style={{ ...COVER, paddingHorizontal: left + middle - inner * 0.8 }}>{center}</View> : null}
      {isInteractive ? <Surface width={room} height={height} mode="tap" onHold={NOTHING} onTouch={pick} testID={testID} /> : null}
      {chosen && tooltip ? <Tooltip x={left + middle + Math.sin(chosen.middle) * ((inner + outer) / 2)} y={top + middle - Math.cos(chosen.middle) * ((inner + outer) / 2)} from={0} to={room} height={height} theme={theme}>{tooltip}</Tooltip> : null}
    </>,
    height
  );
}

export function Radar({ model, id, height = 260, theme, size, format, isAnimated, isInteractive, selected, onSelect, onStep, tooltip, label, value, testID, max }: PlotProps & { max?: number }) {
  const [room, draw] = useRoom(readable(isInteractive, label, value, onStep));
  const { slots, series } = model;
  const count = slots.length;
  const highest = Math.max(0, ...series.flatMap(({ values }) => values.map((one) => one ?? 0)));
  const step = niceStep((max ?? highest) / 4);
  const end = max ?? (highest > 0 ? Math.ceil(highest / step - 1e-9) * step : 1);
  const target = useMemo<Frame>(
    () => ({ id: `${id}|${end}`, min: 0, max: end, isHeavy: false, values: new Map(series.map(({ key, values }) => [key, new Map(slots.map((slot, index) => [slot.key, Math.max(0, values[index] ?? 0)]))])) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, end]
  );
  const { frame } = useMotion(target, isAnimated);
  const widest = Math.min(Math.max(...slots.map((slot) => size.width(slot.label))), 96 * size.scale, room * 0.3);
  const radius = Math.max(20, Math.min((height - 2 * size.line - 16) / 2, room / 2 - widest - 8));
  const box = radius * 2 + 16;
  const middle = box / 2;
  const [cx, cy] = [room / 2, height / 2];
  const turn = (index: number) => (I18nManager.isRTL ? (count - index) % count : index);
  const spoke = (index: number, far: number) => radarPoint(middle, far, turn(index), count);
  const pick = (x: number, y: number, isTap: boolean) => {
    const angle = (Math.atan2(x - cx, cy - y) + FULL) % FULL;
    onSelect(turn(Math.round((angle / FULL) * count) % count), undefined, isTap);
  };
  const isMany = series.length > 1;
  const corners = selected ? series.map((one) => spoke(selected.index, ((frame.values.get(one.key)?.get(slots[selected.index]?.key) ?? 0) / frame.max) * radius)) : [];
  return draw(
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: cx - middle, top: cy - middle }}>
        <Svg width={box} height={box} viewBox={`0 0 ${box} ${box}`}>
          <Path d={[0.25, 0.5, 0.75, 1].map((part) => polygonPath(slots.map((_slot, index) => spoke(index, radius * part)))).join('') + slots.map((_slot, index) => polygonPath([[middle, middle], spoke(index, radius)])).join('')} stroke={theme.grid} strokeWidth={1} fill="none" />
          {series.map((one) => {
            const points = slots.map((slot, index) => spoke(index, Math.min(1, (frame.values.get(one.key)?.get(slot.key) ?? 0) / frame.max) * radius));
            return (
              <G key={one.key} opacity={one.opacity ?? 1}>
                <Path d={polygonPath(points)} fill={one.color} fillOpacity={one.fill === false ? 0 : isMany ? 0.12 : 0.2} stroke={one.color} strokeWidth={one.strokeWidth ?? 2} strokeDasharray={one.dash} strokeLinejoin="round" />
              </G>
            );
          })}
          {selected && corners.length ? <Path d={polygonPath([[middle, middle], spoke(selected.index, radius)])} stroke={theme.axis} strokeWidth={1} fill="none" /> : null}
          {corners.map(([x, y], index) => <Circle key={index} cx={x} cy={y} r={5} fill={series[index].color} stroke={theme.background} strokeWidth={2} />)}
        </Svg>
      </View>
      {slots.map((slot, index) => {
        const [x, y] = [cx - middle + spoke(index, radius + 8)[0], cy - middle + spoke(index, radius + 8)[1]];
        const side = Math.abs(x - cx) < 6 ? 'center' : x > cx ? 'right' : 'left';
        const wide = Math.max(0, side === 'center' ? Math.min(room, 160) : side === 'right' ? room - x : x);
        const isTop = y < cy;
        return (
          <View key={slot.key} pointerEvents="none" style={{ position: 'absolute', width: wide, left: side === 'center' ? x - wide / 2 : side === 'right' ? x : 0, top: side === 'center' ? (isTop ? y - size.line - 1 : y + 1) : y - size.line / 2, alignItems: side === 'center' ? 'center' : side === 'right' ? 'flex-start' : 'flex-end' }}>
            <Words theme={theme} size={size} muted={selected?.index !== index} bold={selected?.index === index} accessible={false}>{slot.label}</Words>
          </View>
        );
      })}
      <View pointerEvents="none" style={{ position: 'absolute', left: cx + 3, top: cy - radius - size.line / 2 + 6 }}><Words theme={theme} size={size} muted accessible={false} style={{ fontSize: 9 }}>{format.ticks([0, end])[1]}</Words></View>
      {isInteractive ? <Surface width={room} height={height} mode="tap" onHold={NOTHING} onTouch={pick} testID={testID} /> : null}
      {selected && corners.length && tooltip ? <Tooltip x={cx - middle + corners[0][0]} y={cy - middle + Math.min(...corners.map(([, y]) => y))} from={0} to={room} height={height} theme={theme}>{tooltip}</Tooltip> : null}
    </>,
    height
  );
}
