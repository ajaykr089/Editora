import { afterEach, describe, expect, it, vi } from 'vitest';
import '../components/ui-tabs';

// The selected tab is kept visible by scrolling the tab strip itself. scrollIntoView() would also scroll
// the page, so a page with tabs below the fold jumped down to them on load and on every resize.

const flush = () => new Promise((resolve) => setTimeout(resolve, 30));

const markup = (selected: string) => `
  <ui-tabs aria-label="Sections" selected="${selected}">
    <button slot="tab" data-value="one">One</button>
    <button slot="tab" data-value="two">Two</button>
    <button slot="tab" data-value="three">Three</button>
    <div slot="panel" data-value="one">First</div>
    <div slot="panel" data-value="two">Second</div>
    <div slot="panel" data-value="three">Third</div>
  </ui-tabs>`;

const rect = (left: number, width: number, top = 0, height = 32) =>
  ({ left, right: left + width, top, bottom: top + height, width, height, x: left, y: top, toJSON() {} }) as DOMRect;

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as any).scrollIntoView;
});

describe('ui-tabs selected-tab scrolling', () => {
  it('never scrolls the page to the tabs', async () => {
    const scrollIntoView = vi.fn();
    (HTMLElement.prototype as any).scrollIntoView = scrollIntoView;
    const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    document.body.innerHTML = markup('2');
    await flush();
    document.querySelector('ui-tabs')!.setAttribute('selected', '0');
    await flush();

    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(windowScroll).not.toHaveBeenCalled();
  });

  it('centres the selected tab inside an overflowing strip', async () => {
    document.body.innerHTML = markup('0');
    await flush();
    const tabs = document.querySelector('ui-tabs')!;
    const nav = tabs.shadowRoot!.querySelector('.nav') as HTMLElement;
    const third = tabs.shadowRoot!.querySelector('.tab[data-index="2"]') as HTMLElement;

    // A 200px strip holding 400px of tabs; the third tab sits at 300-380.
    Object.defineProperty(nav, 'clientWidth', { value: 200, configurable: true });
    Object.defineProperty(nav, 'scrollWidth', { value: 400, configurable: true });
    Object.defineProperty(nav, 'clientHeight', { value: 40, configurable: true });
    Object.defineProperty(nav, 'scrollHeight', { value: 40, configurable: true });
    nav.getBoundingClientRect = () => rect(0, 200, 0, 40);
    third.getBoundingClientRect = () => rect(300, 80, 4);
    const scrollTo = vi.fn();
    (nav as any).scrollTo = scrollTo;

    tabs.setAttribute('selected', '2');
    await flush();

    // Centred: 300 - (200 - 80) / 2 = 240.
    expect(scrollTo).toHaveBeenCalled();
    expect(scrollTo.mock.calls.at(-1)![0]).toMatchObject({ left: 240, top: 0 });
  });

  it('leaves a strip that fits alone', async () => {
    document.body.innerHTML = markup('0');
    await flush();
    const tabs = document.querySelector('ui-tabs')!;
    const nav = tabs.shadowRoot!.querySelector('.nav') as HTMLElement;
    const scrollTo = vi.fn();
    (nav as any).scrollTo = scrollTo;

    tabs.setAttribute('selected', '1');
    await flush();

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
