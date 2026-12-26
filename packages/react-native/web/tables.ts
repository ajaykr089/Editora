import { insertBlocks } from '../../plugins/media-manager/src/ui/picker/insertMedia';
import { isEmptyParagraph } from '../../plugins/shared/blockPlacement';
import { buildGrid, deleteColumn, deleteRow, insertColumn, insertRow, tableRows, type CellFactory } from '../../plugins/table/src/tableGrid';
import type { TableState, TableValue } from '../src/protocol';
import { caretOfDeletion } from './deletion';
import { isRtl, keepWidths, resizeTable, sizeState, type SizeCommand } from './tableSize';

type Cell = HTMLTableCellElement;

const MOST = 50;
const elementOf = (node: Node): Element | null => (node.nodeType === 1 ? (node as Element) : node.parentElement);
const isBlank = (element: Element) => !element.textContent?.replace(/[\u200B\uFEFF]/g, '').trim() && !element.querySelector('img, table, hr, video, audio, iframe');

/** The cell a selection starts in, when it is one of `content`'s. */
export function cellAt(content: HTMLElement, range: Range | null): Cell | null {
  const cell = range && elementOf(range.startContainer)?.closest<Cell>('td, th');
  return cell && content.contains(cell) ? cell : null;
}

function emptyCell(tag: 'td' | 'th'): Cell {
  const cell = document.createElement(tag);
  cell.innerHTML = '<p><br></p>';
  return cell;
}

const isHeaderRow = (row: HTMLTableRowElement | null | undefined): boolean =>
  !!row && (row.parentElement?.tagName === 'THEAD' || [...row.cells].every(({ tagName }) => tagName === 'TH'));

/** A cell of a new row or column is a header where the ones beside it are. */
const cellLike: CellFactory = ({ adding, section, neighbour }) => {
  const row = neighbour?.parentElement as HTMLTableRowElement | null;
  const header = section?.tagName === 'THEAD' || (adding === 'column' ? isHeaderRow(row) : neighbour?.tagName === 'TH' && !isHeaderRow(row));
  return emptyCell(header ? 'th' : 'td');
};

function retag(cell: Cell, tag: 'td' | 'th'): Cell {
  if (cell.tagName === tag.toUpperCase()) return cell;
  const other = document.createElement(tag);
  [...cell.attributes].forEach(({ name, value }) => other.setAttribute(name, value));
  other.append(...cell.childNodes);
  cell.replaceWith(other);
  return other;
}

/** The cells of the first column, without the one the header row has there. */
function firstColumn(table: HTMLTableElement): Cell[] {
  const { grid } = buildGrid(table);
  const skip = isHeaderRow(tableRows(table)[0]) ? 1 : 0;
  return [...new Set(grid.slice(skip).map((line) => line[0]))].filter(Boolean);
}

const tableOf = (cell: Cell) => cell.closest('table') as HTMLTableElement;
/** The web editor keeps a table in an element of its own. */
const wholeOf = (table: HTMLTableElement): HTMLElement => table.closest<HTMLElement>('.rte-table-wrapper') ?? table;

export function tableState(content: HTMLElement, range: Range | null): TableState | null {
  const cell = cellAt(content, range);
  if (!cell) return null;
  const table = tableOf(cell);
  const { grid, places, width } = buildGrid(table);
  const place = places.get(cell);
  if (!place) return null;
  const column = firstColumn(table);
  return {
    row: place.row + 1,
    column: place.col + 1,
    rows: grid.length,
    columns: width,
    headerRow: isHeaderRow(tableRows(table)[0]),
    headerColumn: column.length > 0 && column.every(({ tagName }) => tagName === 'TH'),
    canMergeRight: !!pairToRight(table, cell),
    canMergeDown: !!mergeable(table, cell, 'down'),
    canSplit: place.rowSpan > 1 || place.colSpan > 1,
    ...sizeState(table, place.col + place.colSpan - 1),
  };
}

function caretIn(cell: Cell | undefined, end = false): void {
  if (!cell) return;
  let block: Element = cell;
  const into = () => (end ? block.lastElementChild : block.firstElementChild);
  while (into()?.matches('p, h1, h2, h3, h4, h5, h6, ul, ol, li, blockquote, div')) block = into()!;
  const range = document.createRange();
  range.selectNodeContents(block);
  range.collapse(!end);
  // Behind the <br> that holds an empty line open is no place to type.
  if (end && isBlank(block)) range.setStart(block, 0);
  range.collapse(true);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function insertTable(content: HTMLElement, range: Range | null, { rows, columns, headerRow = true }: TableValue): void {
  const size = (value: number) => Math.min(Math.max(Math.round(value) || 1, 1), MOST);
  const table = document.createElement('table');
  table.className = 'rte-table';
  const body = document.createElement('tbody');
  for (let r = 0; r < size(rows); r += 1) {
    const row = document.createElement('tr');
    const header = headerRow && r === 0;
    for (let c = 0; c < size(columns); c += 1) row.append(emptyCell(header ? 'th' : 'td'));
    if (header) {
      const head = document.createElement('thead');
      head.append(row);
      table.append(head);
    } else body.append(row);
  }
  if (body.rows.length) table.append(body);

  const at = document.createRange();
  const outer = cellAt(content, range);
  if (outer) at.setStartAfter(wholeOf(tableOf(outer))); // Not a table in a table: nobody could use one on a phone.
  else if (range && content.contains(range.endContainer)) at.setStart(range.endContainer, range.endOffset);
  else {
    at.selectNodeContents(content);
    at.collapse(false);
  }
  at.collapse(true);
  if (at.startContainer === content && !outer) {
    const block = content.childNodes[at.startOffset] ?? content.lastElementChild;
    if (block instanceof HTMLElement && isEmptyParagraph(block)) at.selectNodeContents(block);
    at.collapse(false);
  }
  insertBlocks(at, content, [table]);
  if (!table.nextElementSibling) table.insertAdjacentHTML('afterend', '<p><br></p>');
  caretIn(tableRows(table)[0].cells[0]);
}

/** The cell that `cell` can take in on one side: only one that is as high, or as wide, as it is. */
function mergeable(table: HTMLTableElement, cell: Cell, side: 'next' | 'down'): Cell | null {
  const { grid, places } = buildGrid(table);
  const place = places.get(cell);
  if (!place) return null;
  const other = side === 'next' ? grid[place.row]?.[place.col + place.colSpan] : grid[place.row + place.rowSpan]?.[place.col];
  const next = other && places.get(other);
  if (!other || !next || other === cell) return null;
  const fits = side === 'next' ? next.row === place.row && next.rowSpan === place.rowSpan : next.col === place.col && next.colSpan === place.colSpan;
  // A header row is a section of its own, which no cell reaches out of.
  return fits && (side === 'next' || other.closest('thead, tbody, tfoot') === cell.closest('thead, tbody, tfoot')) ? other : null;
}

/** The first of the two cells that become one when `cell` is merged with what is to its right: where text runs from the right, that comes before it. */
function pairToRight(table: HTMLTableElement, cell: Cell): Cell | null {
  if (!isRtl(table)) return mergeable(table, cell, 'next') && cell;
  const { grid, places } = buildGrid(table);
  const { row, col } = places.get(cell)!;
  const before = grid[row]?.[col - 1];
  return before && mergeable(table, before, 'next') === cell ? before : null;
}

function merge(table: HTMLTableElement, cell: Cell, side: 'next' | 'down'): void {
  const other = mergeable(table, cell, side);
  if (!other) return;
  const { places } = buildGrid(table);
  const attribute = side === 'next' ? 'colspan' : 'rowspan';
  const span = side === 'next' ? 'colSpan' : 'rowSpan';
  const total = places.get(cell)![span] + places.get(other)![span];
  if (!isBlank(other)) {
    if (isBlank(cell)) cell.replaceChildren(...other.childNodes);
    else cell.append(...other.childNodes);
  }
  other.remove();
  cell.setAttribute(attribute, String(total));
}

function split(table: HTMLTableElement, cell: Cell): void {
  const { places } = buildGrid(table);
  const place = places.get(cell);
  if (!place) return;
  const rows = tableRows(table);
  // It was as wide as all of them.
  if (place.colSpan > 1) cell.style.width = '';
  if (!cell.getAttribute('style')) cell.removeAttribute('style');
  cell.removeAttribute('colspan');
  cell.removeAttribute('rowspan');
  for (let r = place.row; r < place.row + place.rowSpan; r += 1) {
    // The first cell of the row that comes after the place that was covered.
    const next = [...rows[r].cells].find((candidate) => candidate !== cell && (places.get(candidate)?.col ?? 0) > place.col) ?? null;
    for (let c = 0; c < place.colSpan; c += 1) {
      if (r === place.row && c === 0) continue;
      rows[r].insertBefore(emptyCell(cell.tagName === 'TH' ? 'th' : 'td'), next);
    }
  }
}

function toggleHeaderRow(table: HTMLTableElement): void {
  const [row] = tableRows(table);
  const head = row.closest('thead');
  if (isHeaderRow(row)) {
    const column = firstColumn(table);
    const headerColumn = column.length > 0 && column.every(({ tagName }) => tagName === 'TH');
    [...row.cells].forEach((cell, index) => retag(cell, headerColumn && index === 0 ? 'th' : 'td'));
    if (head) {
      const body = table.tBodies[0] ?? table.appendChild(document.createElement('tbody'));
      body.prepend(...head.rows);
      head.remove();
    }
    return;
  }
  // A cell that reaches down from the first row cannot be in a section of its own.
  const reaches = [...row.cells].some((cell) => cell.rowSpan > 1);
  [...row.cells].forEach((cell) => retag(cell, 'th'));
  if (reaches) return;
  const section = document.createElement('thead');
  section.append(row);
  table.querySelector(':scope > caption, :scope > colgroup:last-of-type')?.after(section);
  if (!section.isConnected) table.prepend(section);
  [...table.tBodies].forEach((body) => !body.rows.length && body.remove());
}

function removeTable(content: HTMLElement, table: HTMLTableElement): void {
  const whole = wholeOf(table);
  const next = whole.nextElementSibling ?? whole.previousElementSibling;
  whole.remove();
  if (!content.firstElementChild) content.innerHTML = '<p><br></p>';
  const block = next && content.contains(next) ? next : content.firstElementChild!;
  const range = document.createRange();
  range.setStart(block, 0);
  range.collapse(true);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export type TableCommand =
  | 'addRowAbove' | 'addRowBelow' | 'addColumnLeft' | 'addColumnRight' | 'deleteRow' | 'deleteColumn' | 'deleteTable'
  | 'toggleHeaderRow' | 'toggleHeaderColumn' | 'mergeRight' | 'mergeDown' | 'splitCell' | SizeCommand;

/** Changes the table the caret is in, and leaves the caret in it. */
export function changeTable(content: HTMLElement, cell: Cell, command: TableCommand, width?: number): void {
  const table = tableOf(cell);
  if (/^(narrow|widen|set)Column|^(fit|reset)Table/.test(command)) {
    const { col, colSpan } = buildGrid(table).places.get(cell)!;
    // The caret stays where it is.
    resizeTable(table, col + colSpan - 1, command as SizeCommand, width);
  } else keepWidths(table, () => restructure(content, table, cell, command));
}

function restructure(content: HTMLElement, table: HTMLTableElement, cell: Cell, command: TableCommand): void {
  const place = buildGrid(table).places.get(cell)!;
  const cellIn = (row: number, col: number): Cell | undefined => {
    const { grid } = buildGrid(table);
    const line = grid[Math.min(Math.max(row, 0), grid.length - 1)];
    return line?.[Math.min(Math.max(col, 0), line.length - 1)];
  };
  switch (command) {
    case 'addRowAbove':
    case 'addRowBelow': {
      const row = insertRow(table, cell, command === 'addRowAbove' ? 'above' : 'below', cellLike);
      caretIn(row?.cells[Math.min(place.col, row.cells.length - 1)] ?? cell);
      return;
    }
    case 'addColumnLeft':
    case 'addColumnRight': {
      // The side as it is seen: where text runs from the right, the next column is to the left.
      const isBefore = (command === 'addColumnLeft') !== isRtl(table);
      insertColumn(table, cell, isBefore ? 'left' : 'right', cellLike);
      caretIn(cellIn(place.row, isBefore ? place.col : place.col + place.colSpan));
      return;
    }
    case 'deleteRow': {
      const head = cell.closest('thead');
      if (!deleteRow(table, cell)) removeTable(content, table);
      else {
        if (head && !head.rows.length) head.remove();
        caretIn(cellIn(place.row, place.col));
      }
      return;
    }
    case 'deleteColumn':
      if (!deleteColumn(table, cell)) removeTable(content, table);
      else caretIn(cellIn(place.row, place.col));
      return;
    case 'deleteTable':
      removeTable(content, table);
      return;
    case 'toggleHeaderRow':
      toggleHeaderRow(table);
      break;
    case 'toggleHeaderColumn': {
      const column = firstColumn(table);
      const on = column.every(({ tagName }) => tagName === 'TH');
      column.forEach((each) => retag(each, on ? 'td' : 'th'));
      break;
    }
    case 'mergeRight': {
      const first = pairToRight(table, cell);
      if (first) merge(table, first, 'next');
      break;
    }
    case 'mergeDown':
      merge(table, cell, 'down');
      break;
    case 'splitCell':
      split(table, cell);
      break;
  }
  caretIn(cellIn(place.row, place.col), true);
}

/** To the next cell or the one before, as Tab does on a computer. Past the last one a row is added. Returns whether it was. */
export function goToCell(cell: Cell, step: -1 | 1): boolean {
  const table = tableOf(cell);
  const cells = tableRows(table).flatMap((row) => [...row.cells]);
  const next = cells[cells.indexOf(cell) + step];
  if (next || step < 0) {
    caretIn(next, true);
    return false;
  }
  const row = keepWidths(table, () => insertRow(table, cell, 'below', cellLike));
  caretIn(row?.cells[0]);
  return !!row;
}

/**
 * Deleting at the edge of a cell, or beside a table. Browsers then join cells, or pull the next paragraph into the table;
 * nothing there is what somebody pressing Backspace wants. The caret goes into the table instead.
 */
export function guardTables(content: HTMLElement, record: (before: string) => void, moved: () => void): void {
  content.addEventListener(
    'beforeinput',
    (event) => {
      const range = caretOfDeletion(content, event);
      if (!range) return;
      const forward = event.inputType.endsWith('Forward');
      const cell = cellAt(content, range);
      let block: Element | null = cell ?? elementOf(range.startContainer);
      while (!cell && block && block.parentElement !== content) block = block.parentElement;
      if (!block || block === content) return;
      const rest = range.cloneRange();
      if (forward) rest.setEnd(block, block.childNodes.length);
      else rest.setStart(block, 0);
      const between = rest.cloneContents();
      if (between.textContent?.replace(/[\u200B\uFEFF]/g, '') || between.querySelector('img, hr, table')) return;
      if (cell) {
        // Lines of the cell can still be joined: only at its very edge is there nothing to delete.
        const lines = [...between.children].filter((line) => line.matches('p, h1, h2, h3, h4, h5, h6, li, ul, ol, blockquote, div'));
        if (lines.length > 1) return;
        document.getSelection()?.collapse(range.startContainer, range.startOffset);
      } else {
        const beside = forward ? block.nextElementSibling : block.previousElementSibling;
        const table = beside?.matches('table') ? (beside as HTMLTableElement) : beside?.matches('.rte-table-wrapper') ? beside.querySelector('table') : null;
        if (!table) return;
        const cells = tableRows(table).flatMap((row) => [...row.cells]);
        // An empty line below a table that is not the last one can go.
        const before = content.innerHTML;
        const goes = !forward && isBlank(block) && !!block.nextElementSibling;
        if (goes) block.remove();
        caretIn(forward ? cells[0] : cells[cells.length - 1], !forward);
        if (goes) record(before);
        moved();
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
}
