import { createElement, forwardRef } from 'react';
import type { ReactElement } from 'react';
import { I18nManager, Platform } from 'react-native';
import type { ColorValue } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg';
import { useIconDefaults } from './IconProvider';
import { parseTransform, parseViewBox, placement, scaleOf } from './geometry';
import type { IconComponent, IconDefinition, IconNode, IconWeight, NamedIconProps } from './types';

const SHAPES = { path: Path, circle: Circle, ellipse: Ellipse, line: Line, polyline: Polyline, polygon: Polygon, rect: Rect, g: G };
const WEIGHTS: Record<IconWeight, number> = { thin: 1.25, regular: 1.5, bold: 1.75 };
const DEFAULT_SIZE = 24;

type Pen = {
  color: ColorValue;
  secondaryColor: ColorValue;
  strokeWidth: number;
  strokeLinecap: 'butt' | 'round' | 'square';
  strokeLinejoin: 'miter' | 'round' | 'bevel';
};

/**
 * `scale` is how many points one unit of this node's drawing covers. Line widths and dashes are given in points
 * and divided by it, so a line is as wide at size 48 as at 16 without relying on `vector-effect`.
 */
function renderNode(node: IconNode, key: number, pen: Pen, scale: number): ReactElement {
  const { tone, transform, vectorEffect: _vectorEffect, ...attrs } = (node.attrs ?? {}) as Record<string, any>;
  const props: Record<string, unknown> = { ...attrs, key };

  if (transform) {
    const matrix = parseTransform(transform);
    props.transform = matrix;
    scale *= scaleOf(matrix);
  }

  if (attrs.stroke == null && (attrs.fill == null || attrs.fill === 'none') && node.tag !== 'g') {
    props.stroke = 'currentColor';
    props.fill = 'none';
  }

  const ink = tone === 'secondary' ? pen.secondaryColor : pen.color;
  if (props.fill === 'currentColor') props.fill = ink;
  if (props.stroke === 'currentColor') props.stroke = ink;

  if (props.stroke != null && props.stroke !== 'none') {
    props.strokeWidth = Number(attrs.strokeWidth ?? pen.strokeWidth) / scale;
    props.strokeLinecap = attrs.strokeLinecap ?? pen.strokeLinecap;
    props.strokeLinejoin = attrs.strokeLinejoin ?? pen.strokeLinejoin;
    if (attrs.strokeDasharray != null) {
      props.strokeDasharray = String(attrs.strokeDasharray).trim().split(/[\s,]+/).map((dash) => Number(dash) / scale);
    }
  }

  return createElement(SHAPES[node.tag], props, node.children?.map((child, index) => renderNode(child, index, pen, scale)));
}

function accessibilityProps(label: string | undefined): Record<string, unknown> {
  // react-native-svg hands these to the DOM as they are on the web, so each platform gets only its own.
  if (Platform.OS === 'web') return label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return label
    ? { accessible: true, accessibilityRole: 'image', accessibilityLabel: label }
    : { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' };
}

const isPositive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isWidth = (value: unknown): value is number => value === 0 || isPositive(value);

/** `chart-line` -> `ChartLineIcon`. */
function componentName(name: string): string {
  return `${name.split(/[-_\s]+/).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('')}Icon`;
}

/** A component for your own icon, with the same props as the built-in ones. */
export function defineIcon(definition: IconDefinition, displayName?: string): IconComponent {
  const box = parseViewBox(definition.viewBox ?? '0 0 24 24');

  const Component = forwardRef<Svg, NamedIconProps>(function EditoraIcon(props, ref) {
    const defaults = useIconDefaults();
    const {
      variant = defaults.variant ?? 'outline',
      size: givenSize,
      color = defaults.color ?? 'black',
      secondaryColor = defaults.secondaryColor ?? color,
      strokeWidth: givenWidth,
      iconWeight,
      strokeLinecap = defaults.strokeLinecap ?? 'round',
      strokeLinejoin = defaults.strokeLinejoin ?? 'round',
      rtl = defaults.rtl,
      label,
      rotate,
      flip,
      ...rest
    } = props;

    const size = isPositive(givenSize) ? givenSize : isPositive(defaults.size) ? defaults.size : DEFAULT_SIZE;
    const strokeWidth = isWidth(givenWidth)
      ? givenWidth
      : iconWeight
        ? WEIGHTS[iconWeight]
        : isWidth(defaults.strokeWidth)
          ? defaults.strokeWidth
          : WEIGHTS[defaults.iconWeight ?? 'regular'];

    const mirror = Boolean(definition.rtlMirror) && (rtl ?? I18nManager.getConstants?.().isRTL ?? I18nManager.isRTL);
    const matrix = placement(box, { rotate, flip, mirror });

    const pen: Pen = { color, secondaryColor, strokeWidth, strokeLinecap, strokeLinejoin };
    const scale = size / Math.max(box.width, box.height);
    const { nodes } = definition.variants[variant] ?? definition.variants.outline;
    const drawing = nodes.map((node, index) => renderNode(node, index, pen, scale));

    return (
      <Svg
        ref={ref}
        width={size}
        height={size}
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        fill="none"
        {...accessibilityProps(label || rest.accessibilityLabel)}
        {...rest}
      >
        {matrix ? <G transform={matrix}>{drawing}</G> : drawing}
      </Svg>
    );
  });
  Component.displayName = displayName ?? componentName(definition.name);
  return Component;
}
