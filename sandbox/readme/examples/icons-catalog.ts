import { listIconCategories, renderIconSvg, searchIcons } from '@editora/icons';

const root = document.getElementById('editor')!;
root.innerHTML = `
  <style>
    .catalog .bar { display: flex; gap: 8px; }
    .catalog input, .catalog select { box-sizing: border-box; padding: 10px 14px; border: 1px solid #d0d7de; border-radius: 8px; font: 15px system-ui, sans-serif; background: #fff; }
    .catalog input { flex: 1; min-width: 0; }
    .catalog .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(136px, 1fr)); grid-auto-rows: 76px; gap: 8px; max-height: 328px; margin-top: 12px; overflow: auto; }
    .catalog .cell { display: grid; justify-items: center; align-content: center; gap: 8px; min-width: 0; border-radius: 8px; color: #24292f; background: #f6f8fa; font: 11px ui-monospace, monospace; }
    .catalog .cell span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  </style>
  <div class="catalog">
    <div class="bar">
      <input type="search" placeholder="Search icons" aria-label="Search icons" />
      <select aria-label="Category">
        <option value="">All categories</option>
        ${listIconCategories().map(({ name, count }) => `<option value="${name}">${name} (${count})</option>`).join('')}
      </select>
    </div>
    <div class="grid"></div>
  </div>`;

const input = root.querySelector('input')!;
const select = root.querySelector('select')!;
const grid = root.querySelector('.grid')!;

const show = () => {
  const results = searchIcons(input.value, { category: select.value || undefined });
  grid.innerHTML = results
    .map(({ name, matchedBy, matched }) => {
      // "trash · bin": say why an icon whose name does not contain the query is here.
      const label = matchedBy === 'name' ? name : `${name} · ${matched}`;
      return `<div class="cell" title="${label}">${renderIconSvg(name, { size: 28 })}<span>${label}</span></div>`;
    })
    .join('');
};

input.addEventListener('input', show);
select.addEventListener('change', show);
show();
