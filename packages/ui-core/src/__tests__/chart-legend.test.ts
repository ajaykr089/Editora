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
  it('names the series of a one-series line, area or bar chart once', async () => {
    for (const type of ['line', 'area', 'bar']) {
      const chart = document.createElement('ui-chart');
      chart.setAttribute('type', type);
      chart.setAttribute('series', JSON.stringify([{ name: 'Orders', data: [{ label: 'Mon', value: 3 }, { label: 'Tue', value: 5 }] }]));
      document.body.append(chart);
      await new Promise((resolve) => setTimeout(resolve, 50));
      const items = Array.from(chart.shadowRoot!.querySelectorAll('.legend-item'), (item) => item.textContent!.trim());
      expect(items, type).toEqual(['Orders']);
    }
  });

  it('leaves the legend out when the only series has no name', async () => {
    for (const type of ['line', 'area', 'bar']) expect(await legend(type), type).toEqual([]);
  });

  it('lists points that have colours of their own', async () => {
    const chart = document.createElement('ui-chart');
    chart.setAttribute('type', 'bar');
    chart.setAttribute('data', JSON.stringify([{ label: 'Up', value: 3, tone: 'success' }, { label: 'Down', value: 5, tone: 'danger' }]));
    document.body.append(chart);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(Array.from(chart.shadowRoot!.querySelectorAll('.legend-item'), (item) => item.textContent!.trim())).toEqual(['Up', 'Down']);
  });

  it('gives every slice of a pie its own colour', async () => {
    expect(new Set(await legend('pie')).size).toBe(3);
  });
});
