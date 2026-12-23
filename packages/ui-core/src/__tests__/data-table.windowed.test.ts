import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-data-table';

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
const row = (index: number) => `<tr data-id="r${index}"><td>${index}</td><td>Name ${index}</td></tr>`;
const rows = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => row(from + i)).join('');

/** A table of 100,000 rows that has only rows 0-20 in the page. */
async function windowed(extra = '') {
  document.body.innerHTML = `<ui-data-table virtualize server-side total-rows="100000" row-offset="0" row-height="40" overscan="2" ${extra}>
    <table><thead><tr><th data-key="id">ID</th><th data-key="name">Name</th></tr></thead><tbody>${rows(0, 20)}</tbody></table>
  </ui-data-table>`;
  const el = document.querySelector('ui-data-table') as HTMLElement;
  const ranges: any[] = [];
  el.addEventListener('virtual-range-change', (event) => ranges.push((event as CustomEvent).detail));
  const frame = el.shadowRoot!.querySelector('.frame') as HTMLElement;
  Object.defineProperty(frame, 'clientHeight', { value: 400, configurable: true });
  await wait();
  const scrollTo = async (index: number) => {
    frame.scrollTop = index * 40;
    frame.dispatchEvent(new Event('scroll'));
    await wait();
  };
  /** What an app does with the event: puts those rows in the page, and says where they start. */
  const render = async (from: number, to: number) => {
    const body = el.querySelector('tbody')!;
    body.querySelectorAll('tr:not([data-virtual-spacer])').forEach((old) => old.remove());
    body.insertAdjacentHTML('beforeend', rows(from, to));
    el.setAttribute('row-offset', String(from));
    await wait();
  };
  const room = () => Array.from(el.querySelectorAll<HTMLElement>('[data-virtual-spacer] td'), (td) => parseInt(td.style.height, 10));
  return { el, ranges, scrollTo, render, room };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('ui-data-table with only some of its rows in the page', () => {
  it('makes room for the rows that are not there, and hides none that are', async () => {
    const { el, room } = await windowed();
    expect(room()).toEqual([0, (100000 - 20) * 40]);
    expect(el.querySelectorAll('[data-hidden-by-virtual]')).toHaveLength(0);
    expect(el.querySelector('table')!.getAttribute('aria-rowcount')).toBe('100000');
  });

  it('asks for the rows under the scroll position, and numbers them by their place in the whole', async () => {
    const { el, ranges, scrollTo, render, room } = await windowed();
    await scrollTo(5000);
    expect(ranges.at(-1)).toEqual({ start: 4998, end: 5011, visible: 14, total: 100000 });

    await render(4998, 5012);
    expect(room()).toEqual([4998 * 40, (100000 - 5012) * 40]);
    const body = el.querySelector('tbody')!;
    expect(body.firstElementChild!.getAttribute('data-virtual-spacer')).toBe('top');
    expect(body.lastElementChild!.getAttribute('data-virtual-spacer')).toBe('bottom');
    expect(body.querySelector('[data-id="r4998"]')!.getAttribute('aria-rowindex')).toBe('4999');
  });

  it('keeps the selection of rows that have left the page', async () => {
    const { el, scrollTo, render } = await windowed('selectable multi-select');
    const picked: any[] = [];
    el.addEventListener('row-select', (event) => picked.push((event as CustomEvent).detail));
    (el.querySelector('[data-id="r3"] td') as HTMLElement).click();
    await scrollTo(5000);
    await render(4998, 5012);
    (el.querySelector('[data-id="r5000"] td') as HTMLElement).click();
    expect(picked.at(-1).ids).toEqual(['r3', 'r5000']);
    expect(picked.at(-1).index).toBe(5000);

    await scrollTo(0);
    await render(0, 14);
    expect(el.querySelector('[data-id="r3"]')!.getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('[data-id="r4"]')!.getAttribute('aria-selected')).toBe('false');
  });

  it('asks again when there are fewer rows than the scroll position', async () => {
    const { el, ranges, scrollTo } = await windowed();
    await scrollTo(5000);
    el.setAttribute('total-rows', '30');
    await wait();
    expect(ranges.at(-1).total).toBe(30);
    expect(ranges.at(-1).start).toBeLessThan(30);
  });
});
