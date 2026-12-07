import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-row';
import { colCss } from '../components/ui-col';
import { ROW_ATTRS, rowCss, UIRow } from '../components/ui-row';
import { parseResponsive, safeCssValue, spaceValue } from '../primitives/responsive-layout';

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

function attrs(values: Record<string, string>) {
  return (name: string) => (name in values ? values[name] : null);
}

function shadowCss(el: Element): string {
  return el.shadowRoot?.querySelector('style')?.textContent || '';
}

const MD = '@media (min-width: 768px)';
const LG = '@media (min-width: 1024px)';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('responsive layout values', () => {
  it('reads one value or a breakpoint object', () => {
    expect(parseResponsive('6')).toEqual({ initial: '6' });
    expect(parseResponsive('{"initial":12,"md":"6","huge":3}')).toEqual({ initial: '12', md: '6' });
    expect(parseResponsive('{not json')).toEqual({});
    expect(parseResponsive('{"md":[1],"lg":{"x":1},"xl":""}')).toEqual({});
    expect(parseResponsive(null)).toEqual({});
    expect(parseResponsive('   ')).toEqual({});
  });

  it('keeps plain CSS values and drops anything that could leave the declaration', () => {
    expect(safeCssValue('calc(1rem + 2px)')).toBe('calc(1rem + 2px)');
    expect(safeCssValue('var(--gap, 8px)')).toBe('var(--gap, 8px)');
    for (const hostile of ['1px; color: red', '1px}', '</style><img src=x>', 'calc(1px', '1px)', '1px /* x', 'url("x")', 'a\\b']) {
      expect(safeCssValue(hostile), hostile).toBeNull();
    }
    expect(spaceValue('md')).toBe('var(--ui-space-md, 12px)');
    expect(spaceValue('none')).toBe('0px');
  });
});

describe('ui-row', () => {
  it('renders a slot and a default 12-column, wrapping flex row', async () => {
    const row = document.createElement('ui-row');
    document.body.appendChild(row);
    await flush();
    expect(row.shadowRoot?.querySelector('slot')).toBeTruthy();
    const css = shadowCss(row);
    expect(css).toContain('--ui-row-columns: 12;');
    expect(css).toContain('flex-wrap: wrap;');
    expect(css).toContain('--ui-row-item-size: initial;');
  });

  it('maps columns, gaps, alignment and cols, per breakpoint', () => {
    const css = rowCss(attrs({
      columns: '24',
      gap: '{"initial":"sm","md":"xl"}',
      rowgap: '2rem',
      align: 'center',
      justify: 'between',
      cols: '{"initial":1,"lg":"auto"}'
    }));
    expect(css).toContain('--ui-row-columns: 24;');
    expect(css).toContain('--ui-row-column-gap: var(--ui-space-sm, 8px);');
    expect(css).toContain('--ui-row-row-gap: 2rem;');
    expect(css).toContain('align-items: center;');
    expect(css).toContain('justify-content: space-between;');
    expect(css).toContain('--ui-row-item-size: min(100%, calc((100% + var(--ui-row-column-gap)) / 1 - var(--ui-row-column-gap)));');
    expect(css).toContain(`${MD} { :host { --ui-row-column-gap: var(--ui-space-xl, 28px); --ui-row-row-gap: var(--ui-space-xl, 28px); } }`);
    expect(css).toContain(`${LG} { :host { --ui-row-item-flex: 0 0 auto; --ui-row-item-size: auto; } }`);
    // rowgap comes after gap, so it wins at the same breakpoint.
    expect(css.indexOf('--ui-row-row-gap: 2rem')).toBeGreaterThan(css.indexOf('--ui-row-row-gap: var(--ui-space-sm'));
  });

  it('ignores values outside their range or vocabulary', () => {
    expect(rowCss(attrs({ columns: '0', cols: '49', align: 'middle', justify: 'space-between', gap: '1px;x' }))).toBe('');
  });

  it('never lets an attribute value into the stylesheet as markup', async () => {
    const row = document.createElement('ui-row');
    row.setAttribute('gap', '</style><img src=x onerror="window.__rowPwned=1">');
    row.setAttribute('columns', '{"initial":"3;}*{color:red"}');
    document.body.appendChild(row);
    await flush();
    expect(row.shadowRoot?.querySelector('img')).toBeNull();
    expect(shadowCss(row)).not.toContain('color:red');
    expect(shadowCss(row)).not.toContain('<img');
  });

  it('re-renders when an attribute changes', async () => {
    const row = document.createElement('ui-row');
    document.body.appendChild(row);
    await flush();
    row.setAttribute('columns', '6');
    await flush();
    expect(shadowCss(row)).toContain('--ui-row-columns: 6;');
    row.removeAttribute('columns');
    await flush();
    expect(shadowCss(row)).not.toContain('--ui-row-columns: 6;');
  });

  it('observes every attribute it maps', () => {
    expect(UIRow.observedAttributes).toEqual(expect.arrayContaining([...ROW_ATTRS]));
  });

  it('keeps the legacy align attribute from centring the text', async () => {
    const row = document.createElement('ui-row');
    row.innerHTML = '<ui-col align="end"></ui-col>';
    row.setAttribute('align', 'center');
    document.body.appendChild(row);
    await flush();
    expect(shadowCss(row)).toContain('text-align: inherit;');
    expect(shadowCss(row.querySelector('ui-col')!)).toContain('text-align: inherit;');
  });

  it('registers ui-col too', () => {
    expect(customElements.get('ui-col')).toBeTruthy();
  });
});

describe('ui-col', () => {
  it('fills the row equally (or takes the row cols size) by default', async () => {
    const col = document.createElement('ui-col');
    document.body.appendChild(col);
    await flush();
    const css = shadowCss(col);
    expect(css).toContain('flex: var(--ui-row-item-flex, 1 1 0%);');
    expect(css).toContain('inline-size: var(--ui-row-item-size, auto);');
    expect(colCss(attrs({}))).toBe('');
  });

  it('sizes a span against the row columns and gutter', () => {
    expect(colCss(attrs({ span: '4' }))).toBe(
      ':host { flex: 0 0 auto; inline-size: min(100%, calc((100% + var(--ui-row-column-gap, 0px)) * 4 / var(--ui-row-columns, 12) - var(--ui-row-column-gap, 0px))); }'
    );
    expect(colCss(attrs({ span: 'fill' }))).toContain('flex: 1 1 0%;');
    expect(colCss(attrs({ span: 'auto' }))).toContain('inline-size: auto;');
    expect(colCss(attrs({ span: 'full' }))).toContain('inline-size: 100%;');
  });

  it('stacks below the first breakpoint when only breakpoint spans are set', () => {
    const css = colCss(attrs({ md: '6', lg: '4' }));
    expect(css.startsWith(':host { flex: var(--ui-row-item-flex, 0 0 auto); inline-size: var(--ui-row-item-size, 100%); }')).toBe(true);
    expect(css).toContain(`${MD} { :host { flex: 0 0 auto; inline-size: min(100%, calc((100% + var(--ui-row-column-gap, 0px)) * 6 /`);
    expect(css).toContain(`${LG} { :host { flex: 0 0 auto; inline-size: min(100%, calc((100% + var(--ui-row-column-gap, 0px)) * 4 /`);
  });

  it('lets the sm/md/lg/xl shorthands win over the same breakpoint in span', () => {
    const css = colCss(attrs({ span: '{"initial":12,"md":3}', md: '6' }));
    expect(css).toContain('* 12 /');
    expect(css).toContain('* 6 /');
    expect(css).not.toContain('* 3 /');
    expect(css.startsWith(':host { flex: 0 0 auto;')).toBe(true);
  });

  it('maps offset, order and align', () => {
    const css = colCss(attrs({ offset: '{"initial":0,"md":2}', order: 'last', align: 'end' }));
    expect(css).toContain('margin-inline-start: 0;');
    expect(css).toContain(`${MD} { :host { margin-inline-start: min(100%, calc((100% + var(--ui-row-column-gap, 0px)) * 2 / var(--ui-row-columns, 12))); } }`);
    expect(css).toContain('order: 9999;');
    expect(css).toContain('align-self: flex-end;');
    expect(colCss(attrs({ offset: 'auto', order: 'first' }))).toBe(':host { margin-inline-start: auto; order: -1; }');
    expect(colCss(attrs({ order: '3' }))).toBe(':host { order: 3; }');
  });

  it('ignores invalid spans, offsets and orders', () => {
    expect(colCss(attrs({ span: '0', offset: '48', order: '1.5', align: 'top' }))).toBe('');
    expect(colCss(attrs({ span: '1/*', md: 'x' }))).toBe('');
  });

  it('uses the theme breakpoint tokens, and ignores ones a media query cannot take', async () => {
    // jsdom does not inherit custom properties, so set them on the element (browsers: checked by hand).
    const col = document.createElement('ui-col');
    col.style.setProperty('--ui-breakpoint-md', '900px');
    col.style.setProperty('--ui-breakpoint-lg', 'var(--x)');
    col.setAttribute('md', '6');
    col.setAttribute('lg', '4');
    document.body.appendChild(col);
    await flush();
    const css = shadowCss(col);
    expect(css).toContain('@media (min-width: 900px)');
    expect(css).toContain(LG);
  });

  it('re-renders on a shorthand change', async () => {
    const col = document.createElement('ui-col');
    document.body.appendChild(col);
    await flush();
    col.setAttribute('lg', '3');
    await flush();
    expect(shadowCss(col)).toContain(`${LG} { :host { flex: 0 0 auto; inline-size: min(100%, calc((100% + var(--ui-row-column-gap, 0px)) * 3 /`);
  });
});
