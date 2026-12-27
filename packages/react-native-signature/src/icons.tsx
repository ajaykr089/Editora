import Svg, { Path } from 'react-native-svg';

const SHAPES = {
  pen: 'M4 20l1.2-4.4L16.6 4.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.4 18.8 4 20zM14.5 6.3l3.2 3.2',
  marker: 'M9 14.5l7.8-9.2a1.8 1.8 0 0 1 2.6-.1l.4.4a1.8 1.8 0 0 1-.1 2.6L10.5 16zM9 14.5l-2 2.2.9 1.6L10.5 16M4 21h16',
  eraser: 'M8.5 19.5l-4.2-4.2a1.8 1.8 0 0 1 0-2.6l8.4-8.4a1.8 1.8 0 0 1 2.6 0l4.4 4.4a1.8 1.8 0 0 1 0 2.6l-8.2 8.2zM8.5 8.5l7 7M8.5 19.5H20',
  undo: 'M8.5 5L4 9.5 8.5 14M4 9.5h10a5 5 0 0 1 0 10h-3',
  redo: 'M15.5 5L20 9.5 15.5 14M20 9.5H10a5 5 0 0 0 0 10h3',
  clear: 'M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.8 11.6a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7M10 11v5M14 11v5',
  remove: 'M6 6l12 12M18 6L6 18',
} as const;

export type IconName = keyof typeof SHAPES;

export const Icon = ({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={SHAPES[name]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
