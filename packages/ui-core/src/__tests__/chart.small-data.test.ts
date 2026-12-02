import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-chart';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
afterEach(() => { document.body.innerHTML = ''; });

async function chart(attrs: Record<string, string>) {
  const el = document.createElement('ui-chart');
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  await tick();
  return el.shadowRoot!;
}

describe('ui-chart with a few points', () => {
  it('lets a few points fit a narrow card instead of a fixed 420px plot', async () => {
    const root = await chart({ type: 'bar', values: '1,2,3,4,5', labels: 'a,b,c,d,e' });
    expect((root.querySelector('.frame') as HTMLElement).getAttribute('style')).toBe('--ui-chart-fit-width: 140px');
    const css = root.querySelector('style')!.textContent!;
    expect(css).toMatch(/\.plot-stage \{[^}]*min-inline-size: min\(var\(--ui-chart-plot-min-width\), var\(--ui-chart-fit-width/);
  });

  it('does not put all-positive bars on an axis that starts below zero', async () => {
    const root = await chart({ type: 'bar', 'value-prefix': '$', values: '8200,11400,9600,12800,6210', labels: 'W1,W2,W3,W4,W5' });
    const ticks = Array.from(root.querySelectorAll('.axis-y span')).map((node) => node.textContent);
    expect(ticks[ticks.length - 1]).toBe('$0');
    expect(ticks.some((text) => text!.includes('-'))).toBe(false);
  });

  it('puts the minus sign before the prefix', async () => {
    const root = await chart({ type: 'line', 'value-prefix': '$', values: '500,-1990', labels: 'a,b', 'show-table': '' });
    const cells = Array.from(root.querySelectorAll('table.data-table tbody td')).map((node) => node.textContent);
    expect(cells).toEqual(['$500', '-$1,990']);
  });

  it('prints the change percentage without the value prefix', async () => {
    const root = await chart({ type: 'line', 'value-prefix': '$', values: '1000,750', labels: 'a,b' });
    expect(root.querySelector('.insight')!.textContent!.replace(/\s+/g, ' ')).toContain('-$250 (-25%)');
  });

  it('describes a donut by its largest slice, not a first-to-last change', async () => {
    const root = await chart({ type: 'donut', 'value-prefix': '$', data: JSON.stringify([{ label: 'Travel', value: 300 }, { label: 'Meals', value: 100 }]) });
    const text = root.querySelector('.insight')!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Largest Travel');
    expect(text).toContain('$300 (75%)');
    expect(text).not.toContain('Range');
  });

  for (const type of ['donut', 'pie']) {
    it(`keeps value-prefix and value-suffix off the ${type} slice shares`, async () => {
      const root = await chart({ type, 'value-prefix': '$', 'value-suffix': ' USD', data: JSON.stringify([{ label: 'Web', value: 3148 }, { label: 'App', value: 4567 }]) });
      const labels = Array.from(root.querySelectorAll('[data-role="plot-hit"]')).map((hit) => hit.getAttribute('aria-label'));
      expect(labels).toEqual(['Web: $3,148 USD (40.8%)', 'App: $4,567 USD (59.2%)']);
    });
  }

  it('uses the heading level it is given for its title (default 3)', async () => {
    const plain = await chart({ title: 'Spend', values: '1,2', labels: 'a,b' });
    expect(plain.querySelector('h3.title')!.textContent).toBe('Spend');
    document.body.innerHTML = '';
    const level2 = await chart({ title: 'Spend', values: '1,2', labels: 'a,b', 'heading-level': '2' });
    expect(level2.querySelector('h2.title')!.textContent).toBe('Spend');
  });
});

describe('ui-chart loading with no data yet', () => {
  it('says it is loading, not that there is no data, and keeps the plot height', async () => {
    const el = document.createElement('ui-chart');
    el.setAttribute('state', 'loading');
    el.setAttribute('title', 'Revenue');
    document.body.appendChild(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const empty = el.shadowRoot!.querySelector('.empty')!;
    expect(empty.textContent).toBe('Loading chart data');
    expect(empty.getAttribute('data-loading')).toBe('true');
    expect(empty.getAttribute('role')).toBe('status');
    el.removeAttribute('state');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(el.shadowRoot!.querySelector('.empty')!.textContent).toBe('No series data available');
    el.remove();
  });
});
