// The parts of react-native and react-native-svg this package uses, so it builds without installing them.
// Not published: an app type-checks the icons against its own copies of both.
declare module 'react-native' {
  export type ColorValue = string | symbol;
  export const Platform: { OS: 'ios' | 'android' | 'web' | 'windows' | 'macos' };
  export const I18nManager: { isRTL: boolean; getConstants?: () => { isRTL: boolean } };
}

declare module 'react-native-svg' {
  import type { Component, ComponentType, ReactNode } from 'react';

  export interface SvgProps {
    children?: ReactNode;
    width?: number | string;
    height?: number | string;
    viewBox?: string;
    color?: unknown;
    fill?: unknown;
    stroke?: unknown;
    strokeWidth?: number | string;
    strokeLinecap?: 'butt' | 'round' | 'square';
    strokeLinejoin?: 'miter' | 'round' | 'bevel';
    title?: string;
    style?: unknown;
    testID?: string;
    accessible?: boolean;
    accessibilityLabel?: string;
  }
  export default class Svg extends Component<SvgProps> {}
  type Shape = ComponentType<any>;
  export const Circle: Shape;
  export const Ellipse: Shape;
  export const G: Shape;
  export const Line: Shape;
  export const Path: Shape;
  export const Polygon: Shape;
  export const Polyline: Shape;
  export const Rect: Shape;
}
