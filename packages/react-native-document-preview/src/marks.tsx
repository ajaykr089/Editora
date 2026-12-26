// The few signs the preview needs, drawn with views: no icon font and no SVG package.
import { View } from 'react-native';

interface Sign {
  color: string;
  size?: number;
}
const middle = { alignItems: 'center', justifyContent: 'center' } as const;
const Bar = ({ color, length, x = 0, y = 0, angle = 0 }: { color: string; length: number; x?: number; y?: number; angle?: number }) => (
  <View style={{ position: 'absolute', width: length, height: 2, borderRadius: 1, backgroundColor: color, transform: [{ translateX: x }, { translateY: y }, { rotate: `${angle}deg` }] }} />
);
export const Cross = ({ color, size = 20 }: Sign) => (
  <View style={{ width: size, height: size, ...middle }}>
    <Bar color={color} length={size * 0.85} angle={45} />
    <Bar color={color} length={size * 0.85} angle={-45} />
  </View>
);
export const Lens = ({ color, size = 20 }: Sign) => (
  <View style={{ width: size, height: size, ...middle }}>
    <View style={{ position: 'absolute', width: size * 0.66, height: size * 0.66, borderRadius: size * 0.33, borderWidth: 2, borderColor: color, transform: [{ translateX: size * -0.1 }, { translateY: size * -0.1 }] }} />
    <Bar color={color} length={size * 0.4} x={size * 0.28} y={size * 0.28} angle={45} />
  </View>
);
/** Points up, or down. */
export const Arrow = ({ color, size = 20, isDown = false }: Sign & { isDown?: boolean }) => (
  <View style={{ width: size, height: size, ...middle }}>
    <Bar color={color} length={size * 0.5} x={size * -0.155} angle={isDown ? 45 : -45} />
    <Bar color={color} length={size * 0.5} x={size * 0.155} angle={isDown ? -45 : 45} />
  </View>
);
export const Rows = ({ color, size = 20 }: Sign) => (
  <View style={{ width: size, height: size, ...middle }}>
    {[-0.3, 0, 0.3].map((y) => (
      <View key={y} style={{ position: 'absolute', transform: [{ translateY: y * size }], flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: color }} />
        <View style={{ width: size * 0.65, height: 2, borderRadius: 1, backgroundColor: color }} />
      </View>
    ))}
  </View>
);
/** An arrow out of a box. */
export const Out = ({ color, size = 20 }: Sign) => (
  <View style={{ width: size, height: size, ...middle }}>
    <View style={{ position: 'absolute', bottom: 0, width: size * 0.76, height: size * 0.56, borderWidth: 2, borderTopWidth: 0, borderColor: color, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} />
    <Bar color={color} length={size * 0.62} y={size * -0.14} angle={90} />
    <Bar color={color} length={size * 0.32} x={size * -0.1} y={size * -0.34} angle={-45} />
    <Bar color={color} length={size * 0.32} x={size * 0.1} y={size * -0.34} angle={45} />
  </View>
);
/** A sheet of paper with a folded corner. */
export const Sheet = ({ color, size = 48 }: Sign) => (
  <View style={{ width: size * 0.76, height: size, borderWidth: 2, borderColor: color, borderRadius: 5, padding: size * 0.14, paddingTop: size * 0.36, gap: size * 0.1 }}>
    {[1, 1, 0.6].map((share, index) => (
      <View key={index} style={{ height: 2, borderRadius: 1, width: `${share * 100}%`, backgroundColor: color }} />
    ))}
  </View>
);
