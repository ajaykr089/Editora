import { createStyleElement } from './injectedStyles';
import { createUiDialog, type UiDialog } from './uiDialog';

/** The dialog that picks one symbol out of many (emoji, special characters): categories, a search, a grid. */
export interface PickerOptions {
  source: Element | null;
  title: string;
  /** Class prefix: `${name}-dialog`, `-tab`, `-search-input`, `-grid`, `-item`. */
  name: string;
  /** The first one is shown when the picker opens. */
  categories: Array<{ id: string; name: string; items: string[] }>;
  describe: (item: string) => string;
  searchLabel: string;
  /** Names the attribute each item carries its symbol in: "emoji" is `data-emoji`. */
  itemData: string;
  itemSize: number;
  onPick: (item: string) => void;
  onClosed?: () => void;
}

const STYLE_ID = 'rte-ui-picker-styles';
const CSS = `
  .rte-ui-picker { height: min(560px, 100%); }
  .rte-ui-picker .rte-ui-dialog-body { display: grid; grid-template: minmax(0, 1fr) / 168px minmax(0, 1fr); gap: 16px; padding: 6px 20px 0 12px; overflow: hidden; }
  .rte-ui-picker-tabs { display: flex; flex-direction: column; gap: 2px; padding: 3px 3px 16px; overflow-y: auto; }
  .rte-ui-picker-tabs button {
    flex: none; min-height: 32px; margin: 0; padding: 5px 10px; border: 0; border-radius: 7px; background: transparent;
    color: var(--rte-ui-muted); font: inherit; font-weight: 500; text-align: left; white-space: nowrap; cursor: pointer;
  }
  .rte-ui-picker-tabs button:hover { background: var(--rte-ui-hover); color: var(--rte-ui-text); }
  .rte-ui-picker-tabs button[aria-pressed="true"] { background: var(--rte-ui-hover); color: var(--rte-ui-text); box-shadow: inset 3px 0 0 var(--rte-ui-accent-line); }
  .rte-ui-picker-main { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; padding-top: 3px; }
  .rte-ui-picker-main .rte-ui-input { flex: none; }
  .rte-ui-picker-grid {
    flex: 1; min-height: 0; display: grid; align-content: start; gap: 4px; padding: 3px 3px 20px; overflow-y: auto; overscroll-behavior: contain;
    grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
  }
  .rte-ui-picker-grid button {
    display: flex; align-items: center; justify-content: center; min-width: 0; height: 40px; margin: 0; padding: 0; border: 0; border-radius: 7px;
    background: transparent; color: var(--rte-ui-text); line-height: 1; cursor: pointer;
  }
  .rte-ui-picker-grid button:hover { background: var(--rte-ui-hover); }
  .rte-ui-picker-grid .rte-ui-empty { grid-column: 1 / -1; margin: 0; }
  .rte-ui-picker :is(.rte-ui-picker-tabs, .rte-ui-picker-grid) button:focus-visible { outline: 2px solid var(--rte-ui-accent-line); outline-offset: 0; }
  @media (max-width: 560px) {
    .rte-ui-picker .rte-ui-dialog-body { grid-template: auto minmax(0, 1fr) / minmax(0, 1fr); gap: 8px; padding: 0 12px; }
    .rte-ui-picker-tabs { flex-direction: row; padding: 3px; overflow: auto hidden; }
    .rte-ui-picker-tabs button { min-height: 40px; }
    .rte-ui-picker-tabs button[aria-pressed="true"] { box-shadow: inset 0 -3px 0 var(--rte-ui-accent-line); }
  }
`;

export function openPicker(options: PickerOptions): UiDialog {
  const { name, categories } = options;
  if (!document.getElementById(STYLE_ID)) {
    const style = createStyleElement();
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const ui = createUiDialog({
    source: options.source,
    title: options.title,
    name,
    dialogClass: `rte-ui-picker ${name}-dialog`,
    width: 640,
    onClosed: options.onClosed,
  });
  ui.footer.remove();

  const tabs = document.createElement('div');
  tabs.className = `rte-ui-picker-tabs ${name}-tabs`;
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Categories');
  const main = document.createElement('div');
  main.className = 'rte-ui-picker-main';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = `rte-ui-input ${name}-search-input`;
  search.placeholder = options.searchLabel;
  search.setAttribute('aria-label', options.searchLabel);
  search.autocomplete = 'off';
  const grid = document.createElement('div');
  grid.className = `rte-ui-picker-grid ${name}-grid`;
  grid.style.fontSize = `${options.itemSize}px`;
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', options.title);
  main.append(search, grid);
  ui.body.append(tabs, main);

  let current = categories[0];

  const render = () => {
    const query = search.value.trim().toLowerCase();
    const items = [...new Set(current.items)].filter(
      (item) => !query || item.toLowerCase().includes(query) || options.describe(item).toLowerCase().includes(query),
    );
    grid.scrollTop = 0;
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = `rte-ui-empty ${name}-no-results`;
      empty.setAttribute('role', 'status');
      empty.textContent = `Nothing found for \u201c${search.value.trim()}\u201d.`;
      grid.replaceChildren(empty);
      return;
    }
    grid.replaceChildren(
      ...items.map((item, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `${name}-item`;
        button.dataset[options.itemData] = item;
        button.textContent = item;
        const label = options.describe(item);
        if (label) {
          button.title = label;
          button.setAttribute('aria-label', label);
        }
        // One Tab stop for the grid: hundreds of them would stand between the search and the close button.
        button.tabIndex = index === 0 ? 0 : -1;
        return button;
      }),
    );
  };

  const focusItem = (item: Element | undefined | null) => {
    if (!(item instanceof HTMLElement)) return;
    grid.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    item.tabIndex = 0;
    item.focus();
  };

  categories.forEach((category) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `${name}-tab`;
    tab.dataset.category = category.id;
    tab.textContent = category.name;
    tab.addEventListener('click', () => {
      current = category;
      showCategory();
      render();
    });
    tabs.append(tab);
  });
  const showCategory = () => {
    for (const tab of Array.from(tabs.children) as HTMLElement[]) {
      const active = tab.dataset.category === current.id;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-pressed', String(active));
    }
  };

  search.addEventListener('input', render);
  search.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const first = grid.querySelector<HTMLElement>('button');
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(first);
    } else if (event.key === 'Enter' && search.value.trim() && first) {
      event.preventDefault();
      first.click();
    }
  });
  grid.addEventListener('keydown', (event) => {
    const items = Array.from(grid.querySelectorAll('button'));
    const index = items.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const columns = Math.max(1, items.filter((item) => item.offsetTop === items[0].offsetTop).length);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + columns, ArrowUp: index - columns, Home: 0, End: items.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (event.key === 'ArrowUp' && next < 0) search.focus();
    else focusItem(items[next]);
  });
  grid.addEventListener('click', (event) => {
    const item = (event.target as Element).closest<HTMLElement>('button');
    const picked = item?.dataset[options.itemData];
    if (!picked) return;
    options.onPick(picked);
    ui.close();
  });

  showCategory();
  render();
  ui.open();
  search.focus();
  return ui;
}
