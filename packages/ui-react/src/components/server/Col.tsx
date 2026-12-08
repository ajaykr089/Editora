import * as React from 'react';

import { createUIElement } from '../_createElement';
import { responsiveAttr, type Responsive } from './_responsive';

/** Columns covered (1-48), `fill` (share what is left), `auto` (content width) or `full` (the whole row). */
export type ColSpan = number | 'fill' | 'auto' | 'full';

export type ColProps = React.HTMLAttributes<HTMLElement> & {
  /** Columns covered, one value or per breakpoint. Without one the column shares the row equally. */
  span?: Responsive<ColSpan>;
  /** Span from 640px up. */
  sm?: ColSpan;
  /** Span from 768px up. */
  md?: ColSpan;
  /** Span from 1024px up. */
  lg?: ColSpan;
  /** Span from 1280px up. */
  xl?: ColSpan;
  /** Columns to skip before this one (0-47), or `auto` to push it to the end of the line. */
  offset?: Responsive<number | 'auto'>;
  /** Place in the row. */
  order?: Responsive<number | 'first' | 'last'>;
  /** Its own cross-axis alignment. */
  align?: Responsive<'start' | 'center' | 'end' | 'stretch' | 'baseline'>;
};

/** Renders the `ui-col` element (see @editora/ui-core): a column inside a `Row`. */
export const Col = React.forwardRef<HTMLElement, ColProps>(function Col(props, ref) {
  const { children, span, sm, md, lg, xl, offset, order, align, ...rest } = props;
  return createUIElement(
    'ui-col',
    {
      ref,
      ...rest,
      span: responsiveAttr(span),
      sm: sm == null ? undefined : String(sm),
      md: md == null ? undefined : String(md),
      lg: lg == null ? undefined : String(lg),
      xl: xl == null ? undefined : String(xl),
      offset: responsiveAttr(offset),
      order: responsiveAttr(order),
      align: responsiveAttr(align)
    },
    children
  );
});
Col.displayName = 'Col';
