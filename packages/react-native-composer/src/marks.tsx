// The few signs the composer needs, drawn with views: no icon font and no SVG package.
import { View } from 'react-native';

interface Look {
  color: string;
  size?: number;
}

const middle = { alignItems: 'center', justifyContent: 'center' } as const;
const Bar = ({ color, length, x = 0, y = 0, angle = 0 }: { color: string; length: number; x?: number; y?: number; angle?: number }) => (
  <View style={{ position: 'absolute', width: length, height: 2, borderRadius: 1, backgroundColor: color, transform: [{ translateX: x }, { translateY: y }, { rotate: `${angle}deg` }] }} />
);

export const Plus = ({ color, size = 20 }: Look) => (
  <View style={{ width: size, height: size, ...middle }}>
    <Bar color={color} length={size * 0.8} />
    <Bar color={color} length={size * 0.8} angle={90} />
  </View>
);

export const Cross = ({ color, size = 20 }: Look) => (
  <View style={{ width: size, height: size, ...middle }}>
    <Bar color={color} length={size * 0.8} angle={45} />
    <Bar color={color} length={size * 0.8} angle={-45} />
  </View>
);

export const Up = ({ color, size = 20 }: Look) => (
  <View style={{ width: size, height: size, ...middle }}>
    <Bar color={color} length={size * 0.75} angle={90} />
    <Bar color={color} length={size * 0.45} x={size * -0.14} y={size * -0.21} angle={-45} />
    <Bar color={color} length={size * 0.45} x={size * 0.14} y={size * -0.21} angle={45} />
  </View>
);

export const Tick = ({ color, size = 20 }: Look) => (
  <View style={{ width: size, height: size, ...middle }}>
    <Bar color={color} length={size * 0.3 + 2} x={size * -0.206} y={size * 0.094} angle={45} />
    <Bar color={color} length={size * 0.58 + 2} x={size * 0.105} y={size * -0.005} angle={-45} />
  </View>
);

export const Square = ({ color, size = 20 }: Look) => <View style={{ width: size * 0.6, height: size * 0.6, margin: size * 0.2, borderRadius: 2, backgroundColor: color }} />;

export const Microphone = ({ color, size = 20 }: Look) => (
  <View style={{ width: size, height: size, alignItems: 'center' }}>
    <View style={{ width: size * 0.36, height: size * 0.58, borderRadius: size * 0.18, backgroundColor: color }} />
    {/* The lower half of a ring. */}
    <View style={{ position: 'absolute', top: size * 0.4, height: size * 0.36, width: size * 0.68, overflow: 'hidden', justifyContent: 'flex-end' }}>
      <View style={{ height: size * 0.68, width: size * 0.68, borderRadius: size * 0.34, borderWidth: 1.75, borderColor: color }} />
    </View>
    <View style={{ position: 'absolute', top: size * 0.75, width: 1.75, height: size * 0.2, backgroundColor: color }} />
  </View>
);

export const Rows = ({ color, size = 20 }: Look) => (
  <View style={{ width: size, height: size, ...middle }}>
    {[-0.28, 0, 0.28].map((y) => (
      <View key={y} style={{ position: 'absolute', transform: [{ translateY: y * size }], flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: color }} />
        <View style={{ width: size * 0.6, height: 2, borderRadius: 1, backgroundColor: color }} />
      </View>
    ))}
  </View>
);
