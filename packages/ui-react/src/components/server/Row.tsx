import * as React from 'react';

import { createUIElement } from '../_createElement';
import { gapValue, responsiveAttr, type Responsive } from './_responsive';

export type RowSpace = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | (string & {}) | number;

export type RowProps = React.HTMLAttributes<HTMLElement> & {
  /** How many columns the row is divided into (1-48, default 12). */
  columns?: Responsive<number>;
  /** Size every child without a span to 1/n of the row, or `auto` (content width). */
  cols?: Responsive<number | 'auto'>;
  /** Gutter between columns and lines: a space token, a CSS length, or a number of pixels (default `lg`). */
  gap?: Responsive<RowSpace>;
  /** Gutter between lines only. */
  rowGap?: Responsive<RowSpace>;
  /** Gutter between columns only. */
  columnGap?: Responsive<RowSpace>;
  /** Cross-axis alignment of the columns. */
  align?: Responsive<'start' | 'center' | 'end' | 'stretch' | 'baseline'>;
  /** Where leftover space goes. */
  justify?: Responsive<'start' | 'center' | 'end' | 'between' | 'around' | 'evenly'>;
  /** Keep every column on one line. */
  nowrap?: boolean;
};

/** Renders the `ui-row` element (see @editora/ui-core): a wrapping row of `Col`s. */
export const Row = React.forwardRef<HTMLElement, RowProps>(function Row(props, ref) {
  const { children, columns, cols, gap, rowGap, columnGap, align, justify, nowrap, ...rest } = props;
  return createUIElement(
    'ui-row',
    {
      ref,
      ...rest,
      columns: responsiveAttr(columns),
      cols: responsiveAttr(cols),
      gap: responsiveAttr(gap, gapValue),
      rowgap: responsiveAttr(rowGap, gapValue),
      columngap: responsiveAttr(columnGap, gapValue),
      align: responsiveAttr(align),
      justify: responsiveAttr(justify),
      nowrap: nowrap ? '' : undefined
    },
    children
  );
});
Row.displayName = 'Row';
