import { ElementBase } from '../ElementBase';
import {
  addDeclarations,
  BREAKPOINTS,
  integerValue,
  parseResponsive,
  responsiveHostCss,
  type Breakpoint,
  type Declarations,
  type ResponsiveValues
} from '../primitives/responsive-layout';

const style = `
  :host {
    display: block;
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex: var(--ui-row-item-flex, 1 1 0%);
    inline-size: var(--ui-row-item-size, auto);
    /* The HTML align attribute is also a legacy text-align hint: keep the inherited value. */
    text-align: inherit;
  }

  :host([hidden]) { display: none; }

  slot { display: contents; }
`;

const COLUMNS = 'var(--ui-row-columns, 12)';
const GAP = 'var(--ui-row-column-gap, 0px)';

function spanDeclarations(value: string): string[] {
  switch (value) {
    case 'fill':
      return ['flex: 1 1 0%;', 'inline-size: auto;'];
    case 'auto':
      return ['flex: 0 0 auto;', 'inline-size: auto;'];
    case 'full':
      return ['flex: 0 0 auto;', 'inline-size: 100%;'];
    default: {
      const span = integerValue(value, 1, 48);
      if (span == null) return [];
      return ['flex: 0 0 auto;', `inline-size: min(100%, calc((100% + ${GAP}) * ${span} / ${COLUMNS} - ${GAP}));`];
    }
  }
}

function offsetDeclarations(value: string): string[] {
  if (value === 'auto') return ['margin-inline-start: auto;'];
  const offset = integerValue(value, 0, 47);
  if (offset == null) return [];
  if (offset === 0) return ['margin-inline-start: 0;'];
  return [`margin-inline-start: min(100%, calc((100% + ${GAP}) * ${offset} / ${COLUMNS}));`];
}

function orderDeclarations(value: string): string[] {
  if (value === 'first') return ['order: -1;'];
  if (value === 'last') return ['order: 9999;'];
  const order = integerValue(value, -9999, 9999);
  return order == null ? [] : [`order: ${order};`];
}

const ALIGN_SELF: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
  baseline: 'baseline'
};

function alignDeclarations(value: string): string[] {
  return ALIGN_SELF[value] ? [`align-self: ${ALIGN_SELF[value]};`] : [];
}

const SHORTHANDS = ['sm', 'md', 'lg', 'xl'] as const;

// The span per breakpoint, from `span` and the sm/md/lg/xl shorthands.
export function colSpans(getAttribute: (name: string) => string | null): ResponsiveValues {
  const spans = parseResponsive(getAttribute('span'));
  for (const bp of SHORTHANDS) {
    const value = getAttribute(bp)?.trim();
    if (value) spans[bp] = value;
  }
  return spans;
}

export function colCss(getAttribute: (name: string) => string | null, element: Element | null = null): string {
  const declarations: Declarations = {};
  const spans = colSpans(getAttribute);
  const add = (values: ResponsiveValues, toDeclarations: (value: string) => string[]) => {
    for (const bp of BREAKPOINTS) {
      const value = values[bp];
      if (value != null) addDeclarations(declarations, bp, toDeclarations(value));
    }
  };

  const hasValidSpan = (bp: Breakpoint) => spans[bp] != null && spanDeclarations(spans[bp]!).length > 0;
  if (!hasValidSpan('initial') && BREAKPOINTS.some((bp) => bp !== 'initial' && hasValidSpan(bp))) {
    // Only breakpoint spans: stack (full width, or the row's cols size) until the first one.
    addDeclarations(declarations, 'initial', [
      'flex: var(--ui-row-item-flex, 0 0 auto);',
      'inline-size: var(--ui-row-item-size, 100%);'
    ]);
  }
  add(spans, spanDeclarations);
  add(parseResponsive(getAttribute('offset')), offsetDeclarations);
  add(parseResponsive(getAttribute('order')), orderDeclarations);
  add(parseResponsive(getAttribute('align')), alignDeclarations);
  return responsiveHostCss(declarations, element);
}

/**
 * A column inside `ui-row`.
 *
 *   <ui-col>Shares the row equally</ui-col>
 *   <ui-col span="4">A third of a 12-column row</ui-col>
 *   <ui-col span="12" md="6" lg="4">Full width on phones, half from md, a third from lg</ui-col>
 *
 * - `span`: how many of the row's columns it covers (1-48), `fill` (share the space left
 *   equally), `auto` (as wide as its content) or `full` (the whole row). One value or a JSON
 *   object keyed by breakpoint (`'{"initial":12,"md":6}'`).
 * - `sm`, `md`, `lg`, `xl`: the span from that breakpoint up (640, 768, 1024, 1280px); they win
 *   over the same breakpoint in `span`. A column with only these is full width below the first.
 * - `offset`: skip that many columns before it (0-47), or `auto` to push it to the end of the line.
 * - `order`: its place in the row (a whole number, `first` or `last`).
 * - `align`: its own cross-axis alignment (start | center | end | stretch | baseline).
 *
 * Without a span a column shares the row equally, or takes the size the row's `cols` sets.
 */
export class UICol extends ElementBase {
  static get observedAttributes() {
    return ['span', 'sm', 'md', 'lg', 'xl', 'offset', 'order', 'align'];
  }

  protected override render(): void {
    const css = colCss((name) => this.getAttribute(name), this);
    this.setContent(`<style>${style}${css ? `\n${css}` : ''}</style><slot></slot>`);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-col')) {
  customElements.define('ui-col', UICol);
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-col': UICol;
  }
}
