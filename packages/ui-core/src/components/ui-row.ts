import { ElementBase } from '../ElementBase';
// A row is almost always used with its columns: importing the row registers both.
import './ui-col';
import {
  addDeclarations,
  BREAKPOINTS,
  integerValue,
  parseResponsive,
  responsiveHostCss,
  spaceValue,
  type Declarations
} from '../primitives/responsive-layout';

const style = `
  :host {
    --ui-row-columns: 12;
    --ui-row-column-gap: var(--ui-row-gap, var(--ui-space-lg, 20px));
    --ui-row-row-gap: var(--ui-row-gap, var(--ui-space-lg, 20px));
    /* Reset what an outer row's cols set, so nested rows start clean. */
    --ui-row-item-flex: initial;
    --ui-row-item-size: initial;
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: stretch;
    column-gap: var(--ui-row-column-gap);
    row-gap: var(--ui-row-row-gap);
    box-sizing: border-box;
    min-inline-size: 0;
    /* The HTML align attribute is also a legacy text-align hint: keep the inherited value. */
    text-align: inherit;
  }

  :host([hidden]) { display: none; }
  :host([nowrap]) { flex-wrap: nowrap; }

  slot { display: contents; }

  ::slotted(:not(ui-col)) {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex: var(--ui-row-item-flex, 1 1 0%);
    inline-size: var(--ui-row-item-size, auto);
  }
`;

const ALIGN: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
  baseline: 'baseline'
};

const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly'
};

const GAP = 'var(--ui-row-column-gap)';

function itemSize(value: string): string[] {
  if (value === 'auto') return ['--ui-row-item-flex: 0 0 auto;', '--ui-row-item-size: auto;'];
  const count = integerValue(value, 1, 48);
  if (count == null) return [];
  return [
    '--ui-row-item-flex: 0 0 auto;',
    `--ui-row-item-size: min(100%, calc((100% + ${GAP}) / ${count} - ${GAP}));`
  ];
}

const HANDLERS: Record<string, (value: string) => string[]> = {
  columns: (value) => {
    const count = integerValue(value, 1, 48);
    return count == null ? [] : [`--ui-row-columns: ${count};`];
  },
  cols: itemSize,
  gap: (value) => {
    const gap = spaceValue(value);
    return gap ? [`--ui-row-column-gap: ${gap};`, `--ui-row-row-gap: ${gap};`] : [];
  },
  columngap: (value) => {
    const gap = spaceValue(value);
    return gap ? [`--ui-row-column-gap: ${gap};`] : [];
  },
  rowgap: (value) => {
    const gap = spaceValue(value);
    return gap ? [`--ui-row-row-gap: ${gap};`] : [];
  },
  align: (value) => (ALIGN[value] ? [`align-items: ${ALIGN[value]};`] : []),
  justify: (value) => (JUSTIFY[value] ? [`justify-content: ${JUSTIFY[value]};`] : [])
};

// columngap/rowgap after gap, so the specific one wins at the same breakpoint.
export const ROW_ATTRS = ['columns', 'cols', 'gap', 'columngap', 'rowgap', 'align', 'justify'] as const;

export function rowCss(getAttribute: (name: string) => string | null, element: Element | null = null): string {
  const declarations: Declarations = {};
  for (const attr of ROW_ATTRS) {
    const values = parseResponsive(getAttribute(attr));
    for (const bp of BREAKPOINTS) {
      const value = values[bp];
      if (value != null) addDeclarations(declarations, bp, HANDLERS[attr](value));
    }
  }
  return responsiveHostCss(declarations, element);
}

/**
 * A row of a column grid: a wrapping flex row whose `ui-col` children take a share of
 * `columns` (12 by default).
 *
 *   <ui-row gap="md">
 *     <ui-col span="12" md="8">Main</ui-col>
 *     <ui-col span="12" md="4">Sidebar</ui-col>
 *   </ui-row>
 *
 * Attributes (each takes one value, or a JSON object keyed by breakpoint, e.g.
 * `cols='{"initial":1,"sm":2,"lg":4}'`; breakpoints are sm 640px, md 768px, lg 1024px, xl 1280px,
 * mobile first):
 * - `columns`: how many columns a row is divided into (1-48, default 12).
 * - `cols`: size every child that has no span of its own to 1/n of the row (1-48), or `auto`
 *   (each child as wide as its content). Without it such children share the row equally.
 * - `gap`, `columngap`, `rowgap`: the gutter, a space token (none | xs | sm | md | lg | xl) or a
 *   CSS length. Default `lg`; the `--ui-row-gap` custom property changes the default.
 * - `align`: cross-axis alignment of the children (start | center | end | stretch | baseline).
 * - `justify`: where leftover space goes (start | center | end | between | around | evenly).
 * - `nowrap`: keep every child on one line.
 *
 * Children that are not `ui-col` behave like a `ui-col` without a span.
 */
export class UIRow extends ElementBase {
  static get observedAttributes() {
    return ['columns', 'cols', 'gap', 'columngap', 'rowgap', 'align', 'justify', 'nowrap'];
  }

  protected override render(): void {
    const css = rowCss((name) => this.getAttribute(name), this);
    this.setContent(`<style>${style}${css ? `\n${css}` : ''}</style><slot></slot>`);
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-row')) {
  customElements.define('ui-row', UIRow);
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-row': UIRow;
  }
}
