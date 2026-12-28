/**
 * Tables. Columns get widths from their content, the way browsers lay out
 * tables that fill the line: every column gets at least its longest word, and
 * the rest of the width goes where the text is. Merged cells span rows and
 * columns. Each row is one line box for pagination, so rows are never cut,
 * except a row taller than a page, which is split between lines. Header rows
 * are repeated at the top of each page the table continues on.
 */

import type { Block, TableNode } from './ast.js';
import { baselineIn, drawPlaced, layoutBlocks, runsRtl, type Ctx, type FlowItem, type LayoutEnv, type LineBox } from './layout.js';
import { StructElem } from './structure.js';
import { COLORS, fitImage, inlineItems, rgb, type Item, type RGB } from './text.js';

const PAD_X = 5;
const PAD_Y = 4;
const BORDER = 0.6;
const BORDER_COLOR: RGB = [0.74, 0.74, 0.77];
const HEADER_BACKGROUND: RGB = [0.95, 0.95, 0.96];

interface Placed {
  line: LineBox;
  top: number;
}

interface Cell {
  row: number;
  column: number;
  rowspan: number;
  colspan: number;
  header: boolean;
  background?: RGB;
  blocks: Block[];
  elem?: StructElem;
  placed: Placed[];
  height: number;
}

interface Size {
  min: number;
  max: number;
}

// ---- measuring --------------------------------------------------------------------

function measureItems(items: Item[]): Size {
  let min = 0;
  let max = 0;
  let run = 0;
  let line = 0;
  for (const item of items) {
    if (item.kind === 'box') {
      run += item.width;
      line += item.width;
    } else if (item.kind === 'glue') {
      min = Math.max(min, run);
      run = 0;
      line += item.width;
    } else if (item.kind === 'penalty') {
      min = Math.max(min, run);
      run = 0;
    } else {
      min = Math.max(min, run);
      max = Math.max(max, line);
      run = 0;
      line = 0;
    }
  }
  return { min: Math.max(min, run), max: Math.max(max, line) };
}

/** The narrowest a cell's content can be (its longest word), and its width without any wrapping. */
function measure(blocks: Block[], env: LayoutEnv, bold: boolean): Size {
  const { fontSize } = env.settings;
  // Measuring must not warn or count anything: the real layout does that.
  const quiet: LayoutEnv = { ...env, resolveLink: () => undefined, onMissingImage: () => undefined, notes: undefined, hyphenate: undefined };
  const owner = new StructElem('P', null);
  const out: Size = { min: 0, max: 0 };
  const add = (size: Size, extra = 0) => {
    out.min = Math.max(out.min, size.min + extra);
    out.max = Math.max(out.max, size.max + extra);
  };
  for (const block of blocks) {
    switch (block.type) {
      case 'paragraph':
      case 'heading': {
        const size = block.type === 'heading' ? fontSize * [2, 1.6, 1.35, 1.15, 1, 0.9][block.level - 1] : fontSize;
        add(measureItems(inlineItems(block.children, { size, bold: bold || block.type === 'heading', color: COLORS.text, owner }, quiet)));
        break;
      }
      case 'code': {
        const face = env.fonts.face({ mono: true });
        const size = fontSize * 0.88;
        const widest = Math.max(0, ...block.text.split('\n').map((line) => (face.width(line.replace(/\t/g, '    ')) * size) / 1000));
        add({ min: Math.min(widest, (face.width('x'.repeat(12)) * size) / 1000), max: widest }, size * 1.6);
        break;
      }
      case 'blockquote':
        add(measure(block.children, env, bold), fontSize * 1.3);
        break;
      case 'list':
        for (const item of block.items) add(measure(item.children, env, bold), fontSize * 1.6);
        break;
      case 'image': {
        const image = env.image(block.src);
        if (image) {
          const { width } = fitImage(image, { width: Infinity, height: env.settings.pageHeight }, block);
          add({ min: Math.min(width, 48), max: width });
        }
        break;
      }
      case 'table': {
        const { columns } = grid(block);
        const sizes = columnSizes(columns, placeCells(block), env);
        add({ min: sizes.reduce((total, size) => total + size.min, 0), max: sizes.reduce((total, size) => total + size.max, 0) });
        break;
      }
      default:
        break;
    }
  }
  return out;
}

// ---- grid ---------------------------------------------------------------------------

function placeCells(node: TableNode): Cell[] {
  const taken: boolean[][] = [];
  const cells: Cell[] = [];
  node.rows.forEach((row, rowIndex) => {
    taken[rowIndex] ??= [];
    let column = 0;
    for (const cell of row.cells) {
      while (taken[rowIndex][column]) column += 1;
      const rowspan = Math.max(1, Math.min(cell.rowspan ?? 1, node.rows.length - rowIndex));
      const colspan = Math.max(1, Math.min(cell.colspan ?? 1, 1000));
      for (let r = rowIndex; r < rowIndex + rowspan; r += 1) {
        taken[r] ??= [];
        for (let c = column; c < column + colspan; c += 1) taken[r][c] = true;
      }
      cells.push({ row: rowIndex, column, rowspan, colspan, header: !!cell.header, background: rgb(cell.background), blocks: cell.children, placed: [], height: 0 });
      column += colspan;
    }
  });
  return cells;
}

function grid(node: TableNode): { columns: number } {
  const cells = placeCells(node);
  return { columns: Math.max(0, ...cells.map((cell) => cell.column + cell.colspan)) };
}

function columnSizes(columns: number, cells: Cell[], env: LayoutEnv): Size[] {
  const sizes: Size[] = Array.from({ length: columns }, () => ({ min: 0, max: 0 }));
  const measured = cells.map((cell) => {
    const size = measure(cell.blocks, env, cell.header);
    return { cell, min: size.min + PAD_X * 2, max: size.max + PAD_X * 2 };
  });
  for (const { cell, min, max } of measured) {
    if (cell.colspan !== 1) continue;
    sizes[cell.column].min = Math.max(sizes[cell.column].min, min);
    sizes[cell.column].max = Math.max(sizes[cell.column].max, max);
  }
  // Spanning cells widen the columns they cover, evenly, when those are too narrow for them.
  for (const { cell, min, max } of measured) {
    if (cell.colspan === 1) continue;
    const span = sizes.slice(cell.column, cell.column + cell.colspan);
    for (const key of ['min', 'max'] as const) {
      const have = span.reduce((total, size) => total + size[key], 0);
      const need = key === 'min' ? min : max;
      if (need > have) for (const size of span) size[key] += (need - have) / span.length;
    }
  }
  for (const size of sizes) size.max = Math.max(size.max, size.min);
  return sizes;
}

const PT_PER_PX = 0.75;

/** The widths the document gives the columns, scaled down to the line, and none narrower than its longest word. */
function givenWidths(given: number[] | undefined, sizes: Size[], width: number): number[] | undefined {
  if (!given?.some((value) => value > 0)) return undefined;
  const wanted = sizes.map((size, index) => (given[index] > 0 ? given[index] * PT_PER_PX : size.max));
  const total = wanted.reduce((sum, value) => sum + value, 0);
  // A table with a width for only some columns fills the line, as in a browser.
  const complete = sizes.every((_, index) => given[index] > 0);
  const target = complete ? Math.min(total, width) : width;
  const scaled = wanted.map((value) => (value * target) / total);
  const missing = scaled.map((value, index) => Math.max(0, sizes[index].min - value));
  const spare = scaled.map((value, index) => Math.max(0, value - sizes[index].min));
  const need = missing.reduce((sum, value) => sum + value, 0);
  const have = spare.reduce((sum, value) => sum + value, 0);
  if (!need) return scaled;
  if (have < need) {
    // Not even the longest words fit: every column gets just that, or the usual layout cuts words.
    const least = sizes.map((size) => size.min);
    return least.reduce((sum, value) => sum + value, 0) <= width ? least : undefined;
  }
  return scaled.map((value, index) => value + missing[index] - (spare[index] * need) / have);
}

/** Share the table width between columns. */
function columnWidths(sizes: Size[], width: number): number[] {
  const min = sizes.reduce((total, size) => total + size.min, 0);
  const max = sizes.reduce((total, size) => total + size.max, 0);
  if (max <= width) {
    // Everything fits unwrapped: spread the spare width in proportion to content.
    return sizes.map((size) => size.max + (max > 0 ? ((width - max) * size.max) / max : (width - max) / sizes.length));
  }
  if (min <= width) {
    // Give each column its minimum, then share the rest by how much more each would like.
    const want = max - min;
    return sizes.map((size) => size.min + (want > 0 ? ((width - min) * (size.max - size.min)) / want : 0));
  }
  // Too narrow even for the longest words: scale down, and words are cut.
  return sizes.map((size) => (size.min * width) / min);
}

// ---- cells ---------------------------------------------------------------------------

/** Stack a cell's flow: gaps collapse, and none at the top or bottom; page breaks inside cells are ignored. */
function stack(items: FlowItem[]): { placed: Placed[]; height: number } {
  const placed: Placed[] = [];
  let y = 0;
  let gap = 0;
  for (const item of items) {
    if (item.kind === 'gap') gap = Math.max(gap, item.size);
    else if (item.kind === 'line') {
      if (placed.length) y += gap;
      placed.push({ line: item, top: y });
      y += item.height;
      gap = 0;
    }
  }
  return { placed, height: y };
}

/** Split stacked lines into slices at most `height` tall, breaking only between lines. */
function slice(placed: Placed[], height: number): Array<{ placed: Placed[]; height: number }> {
  const slices: Array<{ placed: Placed[]; height: number }> = [];
  let start = 0;
  let current: Placed[] = [];
  for (const entry of placed) {
    if (current.length && entry.top + entry.line.height - start > height) {
      const last = current[current.length - 1];
      slices.push({ placed: current, height: last.top + last.line.height });
      // The next piece starts where this one's last line ends, so the space between paragraphs is kept.
      start += last.top + last.line.height;
      current = [];
    }
    current.push({ line: entry.line, top: entry.top - start });
  }
  if (current.length) slices.push({ placed: current, height: current[current.length - 1].top + current[current.length - 1].line.height });
  return slices;
}

// ---- the table ----------------------------------------------------------------------

export function table(node: TableNode, ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const cells = placeCells(node);
  const columns = Math.max(0, ...cells.map((cell) => cell.column + cell.colspan));
  if (!columns) return [];
  const { fontSize, lineHeight, pageHeight } = env.settings;
  const sizes = columnSizes(columns, cells, env);
  const widths = givenWidths(node.widths, sizes, ctx.width) ?? columnWidths(sizes, ctx.width);
  const across = (start: number, end: number) => widths.slice(start, end).reduce((total, width) => total + width, 0);
  // In a right-to-left table the first column is on the right.
  const rtl = runsRtl([node], ctx, env);
  const leftOf = (cell: Cell) => (rtl ? ctx.x + ctx.width - across(0, cell.column + cell.colspan) : ctx.x + across(0, cell.column));
  const rows = node.rows.length;

  // Header rows: the leading rows made only of header cells, with no cell reaching below them.
  let headerRows = 0;
  while (headerRows < rows) {
    const inRow = cells.filter((cell) => cell.row === headerRows);
    if (!inRow.length || !inRow.every((cell) => cell.header)) break;
    headerRows += 1;
  }
  if (cells.some((cell) => cell.row < headerRows && cell.row + cell.rowspan > headerRows)) headerRows = 0;

  const elem = ctx.parent.child('Table');
  const rowElems = Array.from({ length: rows }, () => elem.child('TR'));
  for (const cell of cells) {
    const scope = cell.header ? (cell.row < headerRows ? 'Column' : 'Row') : undefined;
    cell.elem = rowElems[cell.row].child(cell.header ? 'TH' : 'TD', {
      ...(scope ? { scope } : {}),
      ...(cell.rowspan > 1 ? { rowspan: cell.rowspan } : {}),
      ...(cell.colspan > 1 ? { colspan: cell.colspan } : {}),
    });
    const width = across(cell.column, cell.column + cell.colspan);
    const inner: Ctx = {
      x: leftOf(cell) + PAD_X,
      width: Math.max(1, width - PAD_X * 2),
      parent: cell.elem,
      color: COLORS.text,
      bold: cell.header,
      paragraphGap: fontSize * 0.4,
      frames: [],
      listDepth: 0,
      rtl,
    };
    Object.assign(cell, stack(layoutBlocks(cell.blocks, inner, env)));
  }

  // Row heights: the tallest cell in each row; cells spanning rows stretch the last row they cover.
  const minimum = fontSize * lineHeight + PAD_Y * 2;
  const heights = Array.from({ length: rows }, () => minimum);
  for (const cell of cells) if (cell.rowspan === 1) heights[cell.row] = Math.max(heights[cell.row], cell.height + PAD_Y * 2);
  for (const cell of cells) {
    if (cell.rowspan === 1) continue;
    const have = heights.slice(cell.row, cell.row + cell.rowspan).reduce((total, height) => total + height, 0);
    if (cell.height + PAD_Y * 2 > have) heights[cell.row + cell.rowspan - 1] += cell.height + PAD_Y * 2 - have;
  }
  // Rows tied together by a cell spanning them move to a new page together.
  const joined = heights.map((_, row) => cells.some((cell) => cell.row <= row && cell.row + cell.rowspan > row + 1));

  /** `edges` says which horizontal borders to draw: pieces of a split row have none where they were cut, as in CSS. */
  const drawCell = (canvas: Parameters<LineBox['draw']>[0], cell: Cell, top: number, height: number, placed: Placed[], edges = { top: true, bottom: true }) => {
    const left = leftOf(cell);
    const width = across(cell.column, cell.column + cell.colspan);
    canvas.artifact(() => {
      const fill = cell.background ?? (cell.header ? HEADER_BACKGROUND : undefined);
      if (fill) canvas.fillRect(left, top, width, height, fill);
      if (edges.top && edges.bottom) canvas.strokeRect(left, top, width, height, BORDER_COLOR, BORDER);
      else {
        const half = BORDER / 2;
        canvas.fillRect(left - half, top, BORDER, height, BORDER_COLOR);
        canvas.fillRect(left + width - half, top, BORDER, height, BORDER_COLOR);
        if (edges.top) canvas.fillRect(left - half, top - half, width + BORDER, BORDER, BORDER_COLOR);
        if (edges.bottom) canvas.fillRect(left - half, top + height - half, width + BORDER, BORDER, BORDER_COLOR);
      }
    });
    cell.elem!.ensureAttached();
    drawPlaced(canvas, placed, top + PAD_Y);
  };

  /** Links go to, and footnotes hang on, lines inside the cells. */
  const inside = (lines: Placed[]): Pick<LineBox, 'anchors' | 'notes'> => ({ anchors: lines.flatMap(({ line }) => line.anchors ?? []), notes: lines.flatMap(({ line }) => line.notes ?? []) });

  const boxes: LineBox[] = [];
  const headerBoxes: LineBox[] = [];
  for (let row = 0; row < rows; row += 1) {
    const starting = cells.filter((cell) => cell.row === row);
    const spanTouches = cells.some((cell) => cell.rowspan > 1 && cell.row <= row && cell.row + cell.rowspan > row);
    const header = row < headerRows;
    const room = pageHeight - (header ? 0 : headerRows ? heights.slice(0, headerRows).reduce((total, height) => total + height, 0) : 0);
    if (heights[row] > room && !spanTouches && !header && room > minimum * 2) {
      // Taller than a page: split the row between lines into pieces of about a quarter page, which fill pages
      // like lines of text do.
      const pieces = starting.map((cell) => slice(cell.placed, Math.max(minimum, room / 4)));
      const count = Math.max(...pieces.map((cellPieces) => cellPieces.length));
      for (let piece = 0; piece < count; piece += 1) {
        const first = piece === 0;
        const last = piece === count - 1;
        const padding = (first ? PAD_Y : 0) + (last ? PAD_Y : 0);
        const height = Math.max(fontSize * lineHeight, ...pieces.map((cellPieces) => cellPieces[piece]?.height ?? 0)) + padding;
        boxes.push({
          kind: 'line',
          height,
          baseline: PAD_Y + baselineIn(fontSize * lineHeight, fontSize, env),
          keepWithNext: false,
          frames: ctx.frames,
          ...inside(pieces.flatMap((cellPieces) => cellPieces[piece]?.placed ?? [])),
          draw(canvas, top) {
            starting.forEach((cell, index) => {
              const placed = (pieces[index][piece]?.placed ?? []).map((entry) => ({ ...entry, top: entry.top + (first ? 0 : -PAD_Y) }));
              drawCell(canvas, cell, top, height, placed, { top: first, bottom: last });
            });
          },
        });
      }
      continue;
    }
    const box: LineBox = {
      kind: 'line',
      height: heights[row],
      baseline: PAD_Y + baselineIn(fontSize * lineHeight, fontSize, env),
      keepWithNext: joined[row] || header,
      frames: ctx.frames,
      ...inside(starting.flatMap((cell) => cell.placed)),
      draw(canvas, top) {
        for (const cell of starting) {
          const height = heights.slice(cell.row, cell.row + cell.rowspan).reduce((total, value) => total + value, 0);
          drawCell(canvas, cell, top, height, cell.placed);
        }
      },
    };
    (header ? headerBoxes : boxes).push(box);
  }

  // Repeat the header on later pages, unless it would take a third of the page.
  const headerHeight = headerBoxes.reduce((total, box) => total + box.height, 0);
  if (headerBoxes.length && headerHeight < pageHeight / 3) for (const box of boxes) box.header = headerBoxes;
  return [{ kind: 'gap', size: ctx.paragraphGap }, ...headerBoxes, ...boxes, { kind: 'gap', size: ctx.paragraphGap }];
}
