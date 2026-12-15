import React from 'react';
import { toneColors } from './_tones';

// Keycaps match the ui-kbd element: a compact cap with a 1px edge and a pressed-in bottom line.
const SIZE_STYLES = {
  sm: { fontSize: 11, gap: 3, height: 18, padX: 4 },
  md: { fontSize: 12, gap: 4, height: 20, padX: 5 },
  lg: { fontSize: 13, gap: 5, height: 24, padX: 6 },
} as const;

const TONE_STYLES = {
  default: toneColors('default'),
  neutral: toneColors('neutral'),
  brand: toneColors('brand'),
  info: toneColors('info'),
  success: toneColors('success'),
  warning: toneColors('warning'),
  danger: toneColors('danger'),
} as const;

export type KbdProps = React.HTMLAttributes<HTMLElement> & {
  as?: keyof React.JSX.IntrinsicElements;
  keys?: readonly React.ReactNode[];
  separator?: React.ReactNode;
  size?: keyof typeof SIZE_STYLES;
  tone?: keyof typeof TONE_STYLES;
};

function resolveItems(keys: readonly React.ReactNode[] | undefined, children: React.ReactNode) {
  if (keys?.length) return keys;
  return React.Children.toArray(children);
}

export const Kbd = React.forwardRef<HTMLElement, KbdProps>(function Kbd(
  {
    as = 'span',
    keys,
    separator = '+',
    size = 'md',
    tone = 'default',
    className,
    style,
    children,
    ...rest
  },
  forwardedRef
) {
  const Component = as as keyof React.JSX.IntrinsicElements;
  const items = resolveItems(keys, children);
  const sizing = SIZE_STYLES[size];
  const colors = TONE_STYLES[tone];

  return React.createElement(
    Component,
    {
      ref: forwardedRef,
      className,
      style: {
        alignItems: 'center',
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: sizing.gap,
        lineHeight: 1,
        verticalAlign: 'middle',
        ...style,
      },
      ...rest,
    },
    items.map((item, index) => (
      <React.Fragment key={index}>
        {index > 0 ? (
          <span
            aria-hidden="true"
            style={{
              alignItems: 'center',
              alignSelf: 'center',
              color: 'var(--ui-color-muted, #526175)',
              display: 'inline-flex',
              fontSize: sizing.fontSize,
              lineHeight: 1,
            }}
          >
            {separator}
          </span>
        ) : null}
        <kbd
          style={{
            background: colors.background,
            border: `1px solid ${colors.border}`,
            borderRadius: 'var(--ui-control-radius-1, 4px)',
            boxShadow: `inset 0 -1px 0 ${colors.border}`,
            boxSizing: 'border-box',
            color: colors.color,
            justifyContent: 'center',
            alignItems: 'center',
            alignSelf: 'center',
            display: 'inline-flex',
            fontFamily: "var(--ui-font-family-mono, var(--font-mono, ui-monospace, 'SF Mono', Menlo, Monaco, Consolas, monospace))",
            fontSize: sizing.fontSize,
            fontWeight: 500,
            height: sizing.height,
            lineHeight: 1,
            minWidth: sizing.height,
            padding: `0 ${sizing.padX}px`,
            textAlign: 'center',
            verticalAlign: 'middle',
            whiteSpace: 'nowrap',
          }}
        >
          {item}
        </kbd>
      </React.Fragment>
    ))
  );
});

Kbd.displayName = 'Kbd';

export default Kbd;
