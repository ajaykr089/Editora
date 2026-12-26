/** How wide the columns of a table are: kept as the web editor keeps it, a width in pixels on each cell. */
import { buildGrid } from '../../plugins/table/src/tableGrid';

export const NARROWEST = 48;
const STEP = 24;
/** The finger's part of a handle is this large, and what is seen of it smaller. */
const REACH = 44;
const EDGE = 12;

const pixels = (value: string): number | null => {
  const [, number, unit] = /^([\d.]+)(px|pt)$/.exec(value.trim()) ?? [];
  return number ? Number(number) * (unit === 'pt' ? 4 / 3 : 1) : null;
};

export const isRtl = (table: HTMLTableElement): boolean => getComputedStyle(table).direction === 'rtl';

/** The widths that were set, by column. null for a column that is as wide as its text needs. */
export function givenWidths(table: HTMLTableElement): Array<number | null> {
  const { places, width } = buildGrid(table);
  const widths = Array.from({ length: width }, (): number | null => null);
  places.forEach(({ col, colSpan }, cell) => {
    const given = colSpan === 1 ? pixels(cell.style.width) : null;
    if (given) widths[col] = Math.max(widths[col] ?? 0, given);
  });
  return widths;
}

const hasSize = (table: HTMLTableElement): boolean =>
  !!table.style.width || !!table.style.height || [...buildGrid(table).places.keys()].some((cell) => !!cell.style.width);

export function sizeState(table: HTMLTableElement, column: number): { columnWidth: number | null; sized: boolean } {
  const width = givenWidths(table)[column];
  return { columnWidth: width === null || width === undefined ? null : Math.round(width), sized: hasSize(table) };
}

/** How wide the columns are on the screen. Rounded up: a word that only just fits must not break when that becomes the width. */
function shownWidths(table: HTMLTableElement): number[] {
  const { places, width } = buildGrid(table);
  const rtl = isRtl(table);
  const edges: Array<number | undefined> = [];
  places.forEach(({ col, colSpan }, cell) => {
    const { left, right } = cell.getBoundingClientRect();
    edges[col] ??= rtl ? -right : left;
    edges[col + colSpan] ??= rtl ? -left : right;
  });
  const widths: number[] = [];
  for (let col = 0; col < width; ) {
    // No cell ends between two columns that are merged in every row: they share the width.
    let next = col + 1;
    while (next < width && edges[next] === undefined) next += 1;
    const share = ((edges[next] ?? 0) - (edges[col] ?? 0)) / (next - col);
    while (col < next) widths[col++] = Math.ceil(share - 0.01);
  }
  return widths;
}

function setStyle(element: HTMLElement, property: 'width' | 'height', value: string): void {
  // Written only where it changes something: each cell that is written to is a change for the others in a shared document.
  if (element.style[property] === value) return;
  element.style[property] = value;
  if (!element.getAttribute('style')) element.removeAttribute('style');
}

function setWidths(table: HTMLTableElement, widths: number[], whole = false): void {
  buildGrid(table).places.forEach(({ col, colSpan }, cell) => {
    const width = widths.slice(col, col + colSpan).reduce((sum, each) => sum + each, 0);
    setStyle(cell, 'width', `${width}px`);
  });
  if (whole || pixels(table.style.width)) setStyle(table, 'width', `${widths.reduce((sum, each) => sum + each, 0)}px`);
}

/** After rows, columns or cells came or went: in a table whose columns all have a width, those that are new get one too. */
export function keepWidths<T>(table: HTMLTableElement, change: () => T): T {
  const before = givenWidths(table);
  const result = change();
  if (!table.isConnected || !before.length || before.includes(null)) return result;
  const shown = shownWidths(table);
  setWidths(table, givenWidths(table).map((width, col) => Math.round(width ?? Math.max(shown[col], NARROWEST))));
  return result;
}

/** Room for the table, without its own borders. */
const roomFor = (table: HTMLTableElement): number => {
  const parent = table.parentElement!;
  const { paddingLeft, paddingRight } = getComputedStyle(parent);
  return Math.floor(parent.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)) - 4;
};
const within = (width: number, most: number): number => Math.round(Math.min(Math.max(width, NARROWEST), Math.max(most, NARROWEST)));

function setColumn(table: HTMLTableElement, column: number, width: number, start = shownWidths(table)): void {
  // One that is wider than the screen, from the web editor, does not jump to the width of the screen.
  const most = Math.max(roomFor(table), start[column]);
  setWidths(table, start.map((each, col) => (col === column ? within(width, most) : Math.max(each, NARROWEST))));
}

function scaleTo(table: HTMLTableElement, width: number, start = shownWidths(table), whole = false): void {
  const total = start.reduce((sum, each) => sum + each, 0) || 1;
  const widths = start.map((each) => Math.max(NARROWEST, Math.floor((each / total) * width)));
  // What the narrowest could not give up, the others do.
  let over = widths.reduce((sum, each) => sum + each, 0) - width;
  for (const [col] of [...widths.entries()].sort(([, a], [, b]) => b - a)) {
    const less = Math.min(Math.max(over, 0), widths[col] - NARROWEST);
    widths[col] -= less;
    over -= less;
  }
  setWidths(table, widths, whole);
}

export type SizeCommand = 'narrowColumn' | 'widenColumn' | 'setColumnWidth' | 'fitTable' | 'resetTableSize';

export function resizeTable(table: HTMLTableElement, column: number, command: SizeCommand, width?: number): void {
  if (command === 'fitTable') {
    setStyle(table, 'width', '');
    setStyle(table, 'height', '');
    scaleTo(table, roomFor(table));
  } else if (command === 'resetTableSize') {
    [table, ...buildGrid(table).places.keys()].forEach((element) => {
      setStyle(element, 'width', '');
      setStyle(element, 'height', '');
    });
  } else {
    const start = shownWidths(table);
    if (command === 'setColumnWidth' && !Number.isFinite(width)) throw new Error('setColumnWidth needs a width in pixels.');
    setColumn(table, column, command === 'setColumnWidth' ? width! : start[column] + (command === 'widenColumn' ? STEP : -STEP), start);
  }
}

/** The handles on the table the caret is in: on the edge of its column, and on the corner of the whole table. */
export class TableHandles {
  private cell: HTMLTableCellElement | null = null;
  private dragging = false;
  private line = document.createElement('div');
  private column = document.createElement('div');
  private corner = document.createElement('div');

  constructor(
    private content: HTMLElement,
    private hooks: {
      /** The cell the caret is in, while the text is being changed. */
      cell: () => HTMLTableCellElement | null;
      /** Before the table is changed: a word that is still being composed is finished. */
      begin: () => void;
      /** After every `begin`, also when nothing was changed. */
      ended: () => void;
      record: (before: string) => void;
    },
  ) {
    this.line.className = 'table-line';
    this.column.className = 'table-handle table-handle-column';
    this.corner.className = 'table-handle table-handle-corner';
    for (const element of [this.line, this.column, this.corner]) {
      element.hidden = true;
      // The toolbar has buttons for the same.
      element.setAttribute('aria-hidden', 'true');
      document.body.append(element);
    }
    for (const handle of [this.column, this.corner]) {
      handle.addEventListener('pointerdown', this.drag);
      // The text keeps the focus, and the keyboard stays.
      for (const type of ['mousedown', 'touchstart']) handle.addEventListener(type, (event) => event.preventDefault(), { passive: false });
    }
    // Also of the table by itself, which does not bubble.
    window.addEventListener('scroll', () => this.draw(), { passive: true, capture: true });
    window.addEventListener('resize', () => this.draw());
    content.addEventListener('load', () => this.draw(), true);
  }

  draw(): void {
    if (!this.dragging) this.cell = this.hooks.cell();
    const cell = this.cell?.isConnected ? this.cell : null;
    const table = cell?.closest('table');
    [this.line, this.column, this.corner].forEach((element) => (element.hidden = !table));
    if (!cell || !table) return;
    const whole = table.getBoundingClientRect();
    const rtl = isRtl(table);
    const { left, right } = cell.getBoundingClientRect();
    const edge = rtl ? left : right;
    const screen = document.documentElement.clientWidth;
    // In sight while the top of a long table is not.
    const top = Math.min(Math.max(whole.top, EDGE), whole.bottom - EDGE);
    // A wide table may have been scrolled away from the column.
    const isShown = edge > whole.left - 1 && edge < whole.right + 1;
    this.line.hidden = !isShown;
    this.column.hidden = !isShown;
    const put = (element: HTMLElement, x: number, y: number) => Object.assign(element.style, { left: `${x + window.scrollX}px`, top: `${y + window.scrollY}px` });
    put(this.line, edge - 1, whole.top);
    this.line.style.height = `${whole.height}px`;
    // Not past the side of the screen, which would make the page wider. What is seen of it stays on the edge.
    const handle = (element: HTMLElement, x: number, y: number) => {
      const from = Math.min(Math.max(x - REACH / 2, 0), screen - REACH);
      put(element, from, y);
      element.style.setProperty('--aside', `${Math.min(Math.max(x, EDGE), screen - EDGE) - REACH / 2 - from}px`);
    };
    // Above the table more than in it, where a tap is for the text.
    handle(this.column, edge, top - REACH + EDGE);
    handle(this.corner, rtl ? whole.left : whole.right, whole.bottom - EDGE);
  }

  private drag = (down: PointerEvent): void => {
    down.preventDefault();
    const cell = this.cell;
    const table = cell?.closest('table');
    const place = table && buildGrid(table).places.get(cell!);
    if (!table || !place || this.dragging) return;
    this.hooks.begin();
    const handle = down.currentTarget as HTMLElement;
    /** From when the finger has really moved: track changes marks the finished word a moment after this. */
    let before: string | null = null;
    const start = shownWidths(table);
    const total = start.reduce((sum, each) => sum + each, 0);
    const column = place.col + place.colSpan - 1;
    const side = isRtl(table) ? -1 : 1;
    this.dragging = true;
    handle.setPointerCapture(down.pointerId);
    handle.classList.add('dragging');
    const move = (event: PointerEvent) => {
      const by = (event.clientX - down.clientX) * side;
      // Someone else can delete the table meanwhile. A finger that only trembles sets no width.
      if (!table.isConnected || (before === null && Math.abs(by) < 3)) return;
      before ??= this.content.innerHTML;
      if (handle === this.column) setColumn(table, column, start[column] + by, start);
      else scaleTo(table, Math.min(Math.max(total + by, NARROWEST * start.length), Math.max(roomFor(table), total)), start, true);
      this.draw();
    };
    const end = (event: PointerEvent) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      handle.classList.remove('dragging');
      this.dragging = false;
      if (before !== null && this.content.innerHTML !== before) this.hooks.record(before);
      else if (event.type === 'pointerup' && before === null) this.tapThrough(handle, event);
      this.hooks.ended();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  /** A tap beside what is seen of a handle was for the text there. */
  private tapThrough(handle: HTMLElement, { clientX, clientY }: PointerEvent): void {
    const { left, top } = handle.getBoundingClientRect();
    const aside = parseFloat(handle.style.getPropertyValue('--aside')) || 0;
    const [x, y] = [clientX - left - aside - REACH / 2, clientY - top];
    const isOnIt = handle === this.column ? Math.abs(x) <= 18 && y >= 18 : Math.abs(x) <= 14 && y <= 26;
    if (isOnIt) return;
    const handles = [this.column, this.corner];
    handles.forEach((element) => (element.style.pointerEvents = 'none'));
    const range = document.caretRangeFromPoint(clientX, clientY);
    handles.forEach((element) => (element.style.pointerEvents = ''));
    if (range && this.content.contains(range.startContainer)) document.getSelection()?.collapse(range.startContainer, range.startOffset);
  }
}
