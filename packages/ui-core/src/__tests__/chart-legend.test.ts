import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-chart';

const legend = async (type: string) => {
  const chart = document.createElement('ui-chart') as any;
  chart.setAttribute('type', type);
  chart.setAttribute('data', JSON.stringify([{ label: 'Mon', value: 3 }, { label: 'Tue', value: 5 }, { label: 'Wed', value: 4 }]));
  document.body.append(chart);
  await new Promise((resolve) => setTimeout(resolve, 50));
  return Array.from(chart.shadowRoot.querySelectorAll('.legend-dot'), (dot: any) => dot.getAttribute('style'));
};

afterEach(() => { document.body.innerHTML = ''; });

describe('line chart', () => {
  it('puts every label under its point and draws one marker a point', async () => {
    await legend('line');
    const root = document.querySelector('ui-chart')!.shadowRoot!;
    const labels = Array.from(root.querySelectorAll<HTMLElement>('.axis-x-label'), (label) => parseFloat(label.style.getPropertyValue('--x')));
    const points = Array.from(root.querySelectorAll<HTMLElement>('.plot-hit'), (hit) => parseFloat(hit.style.getPropertyValue('--x')));
    expect(labels).toEqual(points);
    expect(root.querySelectorAll('.marker')).toHaveLength(3);
  });
});

describe('chart legend', () => {
  it('shows the colour a one-series line, area or bar chart is drawn in', async () => {
    for (const type of ['line', 'area', 'bar']) {
      const dots = await legend(type);
      expect(dots.length, type).toBeGreaterThan(0);
      expect(new Set(dots).size, type).toBe(1);
    }
  });

  it('gives every slice of a pie its own colour', async () => {
    expect(new Set(await legend('pie')).size).toBe(3);
  });
});
