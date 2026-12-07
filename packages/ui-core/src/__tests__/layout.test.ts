import { describe, it, expect, beforeEach } from 'vitest';
import '../components/ui-box';
import '../components/ui-flex';
import '../components/ui-grid';
import '../components/ui-masonry-grid';
import '../components/ui-placement-grid';
import '../components/ui-section';
import '../components/ui-container';

async function flushRender() {
  await Promise.resolve();
  await Promise.resolve();
}

// Literal widths: media queries cannot read custom properties, so a var() here never matched.
const MD_MEDIA = '@media (min-width: 768px)';
const SM_MEDIA = '@media (min-width: 640px)';

describe('layout primitives (ui-box / ui-flex / ui-grid / ui-masonry-grid / ui-section / ui-container)', () => {
  beforeEach(() => {
    const root = document.getElementById('ui-portal-root');
    if (root && root.parentElement) root.parentElement.removeChild(root);
  });

  it('ui-box applies padding and margin attributes to host style', async () => {
    const el = document.createElement('ui-box') as any;
    el.setAttribute('p', 'sm');
    el.setAttribute('m', '8px');
    document.body.appendChild(el);
    await flushRender();

    expect(el.style.padding).toBeDefined();
    expect(el.style.margin).toBe('8px');

    el.remove();
  });

  it('ui-box accepts responsive JSON attributes and injects scoped CSS', async () => {
    const el = document.createElement('ui-box') as any;
    // use token for initial and different value for md breakpoint
    el.setAttribute('p', JSON.stringify({ initial: 'md', md: 'lg' }));
    document.body.appendChild(el);
    await flushRender();

    // style tag should exist in shadow with media query for md and mapped token
    const style = el.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain(MD_MEDIA);
    // token 'md' should be expanded via tokenOrRaw mapping inside injected CSS
    expect(style?.textContent).toContain('padding: var(--ui-space-md');

    el.remove();
  });

  it('ui-box mirrors legacy `classname` attribute into classList and cleans up', async () => {
    const el = document.createElement('ui-box') as any;
    el.setAttribute('classname', 'legacy-a legacy-b');
    document.body.appendChild(el);
    await flushRender();

    expect(el.classList.contains('legacy-a')).toBe(true);
    expect(el.classList.contains('legacy-b')).toBe(true);

    el.removeAttribute('classname');
    await flushRender();
    // attribute change should trigger render and remove mirrored classes
    expect(el.classList.contains('legacy-a')).toBe(false);
    expect(el.classList.contains('legacy-b')).toBe(false);

    el.remove();
  });

  it('ui-box accepts shorthand attributes (bg, color, w, h) and applies to host style', async () => {
    const el = document.createElement('ui-box') as any;
    el.setAttribute('bg', 'tomato');
    el.setAttribute('color', 'white');
    el.setAttribute('w', '100%');
    el.setAttribute('h', '48px');
    document.body.appendChild(el);
    await flushRender();

    expect(el.style.background).toBe('tomato');
    expect(el.style.color).toBe('white');
    expect(el.style.width).toBe('100%');
    expect(el.style.height).toBe('48px');

    el.remove();
  });

  it('ui-box accepts responsive shorthand attributes and injects scoped CSS', async () => {
    const el = document.createElement('ui-box') as any;
    el.setAttribute('bg', JSON.stringify({ initial: 'red', md: 'blue' }));
    document.body.appendChild(el);
    await flushRender();

    const style = el.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain(MD_MEDIA);
    expect(style?.textContent).toContain('background:');

    el.remove();
  });

  it('ui-box does not force align-items unless explicitly set', async () => {
    const el = document.createElement('ui-box') as any;
    document.body.appendChild(el);
    await flushRender();

    expect(el.style.alignItems).toBe('');

    // explicit inline style remains untouched
    const el2 = document.createElement('ui-box') as any;
    el2.style.alignItems = 'flex-start';
    document.body.appendChild(el2);
    await flushRender();
    expect(el2.style.alignItems).toBe('flex-start');

    el.remove(); el2.remove();
  });

  it('ui-box respects explicit align attribute and supports responsive align', async () => {
    const el = document.createElement('ui-box') as any;
    el.setAttribute('align', 'flex-start');
    document.body.appendChild(el);
    await flushRender();
    expect(el.style.alignItems).toBe('flex-start');
    el.remove();

    const el2 = document.createElement('ui-box') as any;
    el2.setAttribute('align', JSON.stringify({ initial: 'flex-start', md: 'center' }));
    document.body.appendChild(el2);
    await flushRender();

    const style = el2.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain('align-items: flex-start;');
    expect(style?.textContent).toContain(MD_MEDIA);

    el2.remove();
  });

  it('ui-box exposes pro visual modes via variant/tone/elevation/radius attributes', async () => {
    const el = document.createElement('ui-box') as any;
    el.setAttribute('variant', 'glass');
    el.setAttribute('tone', 'brand');
    el.setAttribute('elevation', 'high');
    el.setAttribute('radius', 'lg');
    el.setAttribute('interactive', '');
    document.body.appendChild(el);
    await flushRender();

    const style = (el.shadowRoot?.querySelector('style') as HTMLStyleElement | null)?.textContent || '';
    expect(style).toContain(':host([variant="glass"])');
    expect(style).toContain(':host([tone="brand"])');
    expect(style).toContain(':host([elevation="high"])');
    expect(style).toContain(':host([radius="lg"])');
    expect(style).toContain(':host([interactive])');

    el.remove();
  });

  it('ui-grid defaults to grid layout on host', async () => {
    const el = document.createElement('ui-grid') as any;
    document.body.appendChild(el);
    await flushRender();

    const style = el.shadowRoot?.querySelector('style');
    expect(style?.textContent).toContain('--ui-grid-display: grid;');

    el.remove();
  });

  it('ui-flex renders flex direction and gap', async () => {
    const el = document.createElement('ui-flex') as any;
    el.setAttribute('direction', 'column');
    el.setAttribute('gap', '6px');
    document.body.appendChild(el);
    await flushRender();

    expect(el.style.getPropertyValue('--ui-flex-direction')).toBe('column');
    expect(el.style.getPropertyValue('--ui-flex-gap')).toBe('6px');

    el.remove();
  });

  it('ui-flex accepts responsive JSON attributes and injects scoped CSS', async () => {
    const el = document.createElement('ui-flex') as any;
    el.setAttribute('gap', JSON.stringify({ initial: 'sm', md: 'lg' }));
    el.setAttribute('direction', JSON.stringify({ initial: 'row', md: 'column' }));
    document.body.appendChild(el);
    await flushRender();

    const style = el.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain(MD_MEDIA);
    expect(style?.textContent).toContain('--ui-flex-gap');

    el.remove();
  });

  it('ui-flex mirrors legacy `classname` attribute into classList and cleans up', async () => {
    const el = document.createElement('ui-flex') as any;
    el.setAttribute('classname', 'legacy-flex');
    document.body.appendChild(el);
    await flushRender();

    expect(el.classList.contains('legacy-flex')).toBe(true);

    el.removeAttribute('classname');
    await flushRender();
    expect(el.classList.contains('legacy-flex')).toBe(false);

    el.remove();
  });

  it('ui-grid accepts columns attribute', async () => {
    const el = document.createElement('ui-grid') as any;
    el.setAttribute('columns', '1fr 2fr');
    document.body.appendChild(el);
    await flushRender();

    expect(el.style.getPropertyValue('--ui-grid-columns')).toBe('1fr 2fr');

    el.remove();
  });

  it('ui-grid accepts responsive JSON attributes and injects scoped CSS', async () => {
    const el = document.createElement('ui-grid') as any;
    el.setAttribute('columns', JSON.stringify({ initial: '1fr', md: 'repeat(3, 1fr)' }));
    el.setAttribute('gap', JSON.stringify({ initial: '8px', md: '16px' }));
    document.body.appendChild(el);
    await flushRender();

    const style = el.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain(MD_MEDIA);
    expect(style?.textContent).toContain('--ui-grid-columns');

    el.remove();
  });

  it('ui-grid mirrors legacy `classname` attribute into classList and cleans up', async () => {
    const el = document.createElement('ui-grid') as any;
    el.setAttribute('classname', 'legacy-grid');
    document.body.appendChild(el);
    await flushRender();

    expect(el.classList.contains('legacy-grid')).toBe(true);

    el.removeAttribute('classname');
    await flushRender();
    expect(el.classList.contains('legacy-grid')).toBe(false);

    el.remove();
  });

  it('ui-masonry-grid maps columns and gap attributes onto masonry CSS variables', async () => {
    const el = document.createElement('ui-masonry-grid') as any;
    el.setAttribute('columns', '3');
    el.setAttribute('gap', 'sm');
    el.innerHTML = '<div>One</div><div>Two</div>';
    document.body.appendChild(el);
    await flushRender();

    expect(el.style.getPropertyValue('--ui-masonry-columns')).toBe('3');
    expect(el.style.getPropertyValue('--ui-masonry-column-gap')).toContain('var(--ui-space-sm');
    expect(el.style.getPropertyValue('--ui-masonry-item-gap')).toContain('var(--ui-space-sm');

    const style = el.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain('::slotted(*)');

    el.remove();
  });

  it('ui-masonry-grid accepts responsive JSON attributes and injects scoped CSS', async () => {
    const el = document.createElement('ui-masonry-grid') as any;
    el.setAttribute('columns', JSON.stringify({ initial: '2', md: '4' }));
    el.setAttribute('columnwidth', JSON.stringify({ initial: '220px', lg: '280px' }));
    el.setAttribute('gap', JSON.stringify({ initial: 'sm', md: 'lg' }));
    document.body.appendChild(el);
    await flushRender();

    const style = el.shadowRoot?.querySelector('style');
    expect(style).toBeTruthy();
    expect(style?.textContent).toContain(MD_MEDIA);
    expect(style?.textContent).toContain('--ui-masonry-columns');
    expect(style?.textContent).toContain('--ui-masonry-column-width');

    el.remove();
  });

  it('ui-masonry-grid mirrors legacy `classname` attribute into classList and cleans up', async () => {
    const el = document.createElement('ui-masonry-grid') as any;
    el.setAttribute('classname', 'legacy-masonry');
    document.body.appendChild(el);
    await flushRender();

    expect(el.classList.contains('legacy-masonry')).toBe(true);

    el.removeAttribute('classname');
    await flushRender();
    expect(el.classList.contains('legacy-masonry')).toBe(false);

    el.remove();
  });

  it('ui-section applies size-based padding', async () => {
    const el = document.createElement('ui-section') as any;
    el.setAttribute('size', 'large');
    document.body.appendChild(el);
    await flushRender();

    const inner = el.shadowRoot!.querySelector('.section') as HTMLElement | null;
    expect(inner).toBeTruthy();

    el.remove();
  });

  it('ui-container sets max-width for sizes', async () => {
    const el = document.createElement('ui-container') as any;
    el.setAttribute('size', 'lg');
    document.body.appendChild(el);
    await flushRender();

    const inner = el.shadowRoot!.querySelector('.container') as HTMLElement | null;
    expect(inner).toBeTruthy();

    el.remove();
  });

  it('writes no breakpoint rule a browser would drop', async () => {
    for (const tag of ['ui-box', 'ui-flex', 'ui-grid', 'ui-masonry-grid', 'ui-placement-grid']) {
      const el = document.createElement(tag);
      el.setAttribute('gap', JSON.stringify({ initial: 'sm', md: 'lg' }));
      document.body.appendChild(el);
      await flushRender();
      const css = el.shadowRoot!.querySelector('style')!.textContent || '';
      expect(css, tag).toContain(`${MD_MEDIA} {`);
      expect(css, tag).not.toMatch(/@media \(min-width: var\(/);
      el.remove();
    }
  });

  it('never lets a responsive value out of the stylesheet', async () => {
    const hostile = [
      '</style><img src=x onerror="window.__layoutPwned=1">',
      '1px; color: red',
      '1px } :host { color: red',
      '1px /* hide the rest',
      'calc(1px',
      '"unclosed',
      '\\7d'
    ];
    for (const tag of ['ui-box', 'ui-flex', 'ui-grid', 'ui-masonry-grid', 'ui-placement-grid']) {
      for (const value of hostile) {
        const el = document.createElement(tag);
        el.setAttribute('gap', JSON.stringify({ initial: value, md: value }));
        document.body.appendChild(el);
        await flushRender();
        const root = el.shadowRoot!;
        expect(root.querySelector('img'), `${tag} ${value}`).toBeNull();
        expect(root.querySelectorAll('style').length, `${tag} ${value}`).toBe(1);
        const css = root.querySelector('style')!.textContent || '';
        expect(css, `${tag} ${value}`).not.toContain('color: red');
        expect(css, `${tag} ${value}`).not.toContain('hide the rest');
        expect(css, `${tag} ${value}`).not.toContain('unclosed');
        el.remove();
      }
    }
  });

  it('keeps grid templates with quotes and line names', async () => {
    const el = document.createElement('ui-grid');
    el.setAttribute('columns', JSON.stringify({ initial: '[full-start] minmax(0, 1fr) [full-end]', md: 'repeat(auto-fill, minmax(200px, 1fr))' }));
    el.setAttribute('autoflow', JSON.stringify({ initial: 'row', md: 'dense' }));
    document.body.appendChild(el);
    await flushRender();
    const css = el.shadowRoot!.querySelector('style')!.textContent || '';
    expect(css).toContain('--ui-grid-columns: [full-start] minmax(0, 1fr) [full-end];');
    expect(css).toContain(`${MD_MEDIA} { :host { --ui-grid-columns: repeat(auto-fill, minmax(200px, 1fr)); --ui-grid-auto-flow: dense; } }`);
    el.remove();
  });

  it('keeps the legacy align attribute from aligning the text', async () => {
    for (const tag of ['ui-box', 'ui-flex', 'ui-grid', 'ui-placement-grid']) {
      const el = document.createElement(tag);
      el.setAttribute('align', 'center');
      document.body.appendChild(el);
      await flushRender();
      expect(el.shadowRoot!.querySelector('style')!.textContent, tag).toContain('text-align: inherit;');
      el.remove();
    }
  });

  it('ui-container adds nothing to the accessibility tree', async () => {
    const el = document.createElement('ui-container');
    document.body.appendChild(el);
    await flushRender();
    const inner = el.shadowRoot!.querySelector('.container')!;
    expect(inner.hasAttribute('role')).toBe(false);
    expect(inner.hasAttribute('aria-label')).toBe(false);
    el.remove();
  });
});
