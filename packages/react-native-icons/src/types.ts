import type { ForwardRefExoticComponent, RefAttributes } from 'react';
import type { ColorValue } from 'react-native';
import type Svg from 'react-native-svg';
import type { SvgProps } from 'react-native-svg';

export type IconVariant = 'outline' | 'solid' | 'duotone';
export type IconWeight = 'thin' | 'regular' | 'bold';
export type IconFlip = 'horizontal' | 'vertical' | 'both';

export type IconTag = 'path' | 'circle' | 'ellipse' | 'line' | 'polyline' | 'polygon' | 'rect' | 'g';

export type IconNode = {
  tag: IconTag;
  attrs?: Record<string, string | number | boolean | undefined>;
  children?: IconNode[];
};

export type IconGlyph = { nodes: IconNode[] };

/** One icon as data. The same shape as in `@editora/icons`, so a definition works on the web and here. */
export type IconDefinition = {
  name: string;
  aliases?: string[];
  viewBox?: string;
  /** Mirror the icon when the app runs right to left (arrows, for example). */
  rtlMirror?: boolean;
  tags?: string[];
  categories?: string[];
  variants: {
    outline: IconGlyph;
    solid?: IconGlyph;
    duotone?: IconGlyph;
  };
};

export type IconStyleProps = {
  /** An icon without the variant you ask for draws its outline. Default: `outline`. */
  variant?: IconVariant;
  /** Width and height. Default: 24. */
  size?: number;
  /** Any React Native color, `PlatformColor` included. Default: black, like `Text`. */
  color?: ColorValue;
  /** The second color of a duotone icon. Default: `color`. */
  secondaryColor?: ColorValue;
  /** Line width, the same at every icon size. Default: 1.5. */
  strokeWidth?: number;
  /** A named line width: `thin` 1.25, `regular` 1.5, `bold` 1.75. `strokeWidth` wins over it. */
  iconWeight?: IconWeight;
  strokeLinecap?: 'butt' | 'round' | 'square';
  strokeLinejoin?: 'miter' | 'round' | 'bevel';
  /** Whether icons that point somewhere are mirrored. Default: the app's own direction (`I18nManager.isRTL`). */
  rtl?: boolean;
};

export type NamedIconProps = Omit<SvgProps, keyof IconStyleProps | 'children' | 'width' | 'height' | 'viewBox' | 'title'> &
  IconStyleProps & {
    /**
     * What a screen reader says. Without it the icon is decoration and screen readers skip it, which is right
     * next to a text label or inside a button that has a label of its own.
     */
    label?: string;
    /** Degrees, clockwise. */
    rotate?: number;
    flip?: IconFlip;
  };

export type IconComponent = ForwardRefExoticComponent<NamedIconProps & RefAttributes<Svg>>;
