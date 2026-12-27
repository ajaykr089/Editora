// The few signs the grid needs, drawn with views: no icon font and no SVG package.
import { View } from 'react-native';

interface Mark {
  color: string;
  size?: number;
}

const middle = { alignItems: 'center', justifyContent: 'center' } as const;
const Bar = ({ color, length, x = 0, y = 0, angle = 0 }: { color: string; length: number; x?: number; y?: number; angle?: number }) => (
  <View style={{ position: 'absolute', width: length, height: 2, borderRadius: 1, backgroundColor: color, transform: [{ translateX: x }, { translateY: y }, { rotate: `${angle}deg` }] }} />
);
const box = (size: number) => ({ width: size, height: size, direction: 'ltr', ...middle });

export const Arrow = ({ color, size = 12, down }: Mark & { down?: boolean }) => (
  <View style={[box(size), down && { transform: [{ rotate: '180deg' }] }]}>
    <Bar color={color} length={size * 0.85} angle={90} />
    <Bar color={color} length={size * 0.55} x={size * -0.17} y={size * -0.22} angle={-45} />
    <Bar color={color} length={size * 0.55} x={size * 0.17} y={size * -0.22} angle={45} />
  </View>
);

export const Cross = ({ color, size = 18 }: Mark) => (
  <View style={box(size)}>
    <Bar color={color} length={size * 0.8} angle={45} />
    <Bar color={color} length={size * 0.8} angle={-45} />
  </View>
);

export const Tick = ({ color, size = 18 }: Mark) => (
  <View style={box(size)}>
    <Bar color={color} length={size * 0.3 + 2} x={size * -0.206} y={size * 0.094} angle={45} />
    <Bar color={color} length={size * 0.58 + 2} x={size * 0.105} y={size * -0.005} angle={-45} />
  </View>
);

export const Dash = ({ color, size = 18 }: Mark) => (
  <View style={box(size)}>
    <Bar color={color} length={size * 0.6} />
  </View>
);

/** `left`: points left. */
export const Chevron = ({ color, size = 16, left }: Mark & { left?: boolean }) => (
  <View style={[box(size), left && { transform: [{ rotate: '180deg' }] }]}>
    <Bar color={color} length={size * 0.5} y={size * -0.15} angle={45} />
    <Bar color={color} length={size * 0.5} y={size * 0.15} angle={-45} />
  </View>
);

export const Lens = ({ color, size = 18 }: Mark) => (
  <View style={box(size)}>
    <View style={{ width: size * 0.66, height: size * 0.66, borderRadius: size, borderWidth: 2, borderColor: color, transform: [{ translateX: size * -0.1 }, { translateY: size * -0.1 }] }} />
    <Bar color={color} length={size * 0.38} x={size * 0.29} y={size * 0.29} angle={45} />
  </View>
);

export const Funnel = ({ color, size = 12 }: Mark) => (
  <View style={box(size)}>
    <Bar color={color} length={size} y={size * -0.33} />
    <Bar color={color} length={size * 0.6} />
    <Bar color={color} length={size * 0.25} y={size * 0.33} />
  </View>
);

export const Columns = ({ color, size = 18 }: Mark) => (
  <View style={[box(size), { flexDirection: 'row', borderWidth: 2, borderRadius: 3, borderColor: color }]}>
    <Bar color={color} length={size - 3} x={size * -0.15} angle={90} />
    <Bar color={color} length={size - 3} x={size * 0.15} angle={90} />
  </View>
);

/** Undo, and with `right` redo: an arrow that turns back. */
export const Turn = ({ color, size = 20, right }: Mark & { right?: boolean }) => (
  <View style={[box(size), right && { transform: [{ scaleX: -1 }] }]}>
    <View style={{ position: 'absolute', left: size * 0.3, top: size * 0.28, width: size * 0.58, height: size * 0.5, borderTopWidth: 2, borderRightWidth: 2, borderBottomWidth: 2, borderColor: color, borderTopRightRadius: size * 0.25, borderBottomRightRadius: size * 0.25 }} />
    <Bar color={color} length={size * 0.42} x={size * -0.24} y={size * -0.31} angle={-45} />
    <Bar color={color} length={size * 0.42} x={size * -0.24} y={size * -0.07} angle={45} />
  </View>
);
