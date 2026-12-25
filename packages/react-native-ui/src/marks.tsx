// The few signs the components need, drawn with views: no icon font and no SVG package.
import { createElement, isValidElement, type ComponentType, type ReactNode } from 'react';
import { View } from 'react-native';

/** An icon, or a function that draws it in the color and size that fit. */
export type Icon = ReactNode | ((look: { color: string; size: number }) => ReactNode);
export function drawIcon(icon: Icon, color: string, size: number): ReactNode {
  if (typeof icon === 'function') return icon({ color, size });
  // Components made with `forwardRef` or `memo`, as in most icon sets, are objects.
  if (icon && typeof icon === 'object' && '$$typeof' in icon && !isValidElement(icon)) return createElement(icon as unknown as ComponentType<{ color: string; size: number }>, { color, size });
  return icon;
}

// React Native swaps left and right borders in right-to-left apps, so none of these is made of single borders.
const Bar = ({ color, length, x = 0, y = 0, angle }: { color: string; length: number; x?: number; y?: number; angle: number }) => (
  <View style={{ position: 'absolute', width: length, height: 2, borderRadius: 1, backgroundColor: color, transform: [{ translateX: x }, { translateY: y }, { rotate: `${angle}deg` }] }} />
);
const CENTERED = { alignItems: 'center', justifyContent: 'center' } as const;

export const Tick = ({ color, size }: { color: string; size: number }) => (
  <View style={{ width: size, height: size, ...CENTERED }}>
    <Bar color={color} length={size * 0.3 + 2} x={size * -0.206} y={size * 0.094} angle={45} />
    <Bar color={color} length={size * 0.58 + 2} x={size * 0.105} y={size * -0.005} angle={-45} />
  </View>
);

/** Half of a square that stands on its corner. The half at the end of the line is the one to show, on either side. */
export const Chevron = ({ color, direction }: { color: string; direction: 'down' | 'forward' | 'back' }) => {
  const down = direction === 'down';
  const back = direction === 'back';
  return (
    <View style={{ overflow: 'hidden', ...(down ? { width: 14, height: 7, alignItems: 'center', justifyContent: 'flex-end' } : { width: 7, height: 14, alignItems: back ? 'flex-start' : 'flex-end', justifyContent: 'center' }) }}>
      <View style={{ width: 9, height: 9, flexShrink: 0, borderWidth: 2, borderColor: color, transform: [{ rotate: '45deg' }], ...(down ? { marginBottom: 2 } : back ? { marginStart: 2 } : { marginEnd: 2 }) }} />
    </View>
  );
};

export const Cross = ({ color, size }: { color: string; size: number }) => (
  <View style={{ width: size, height: size, ...CENTERED }}>
    <Bar color={color} length={size * 0.8} angle={45} />
    <Bar color={color} length={size * 0.8} angle={-45} />
  </View>
);
