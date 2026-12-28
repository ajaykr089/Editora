/**
 * Stack line boxes onto pages. Gaps between blocks collapse to the largest
 * one and disappear at the top and bottom of a page. When a line does not fit,
 * the lines before it that must stay with it (headings, the first and last two
 * lines of a paragraph) move to the next page too, unless that would leave the
 * page empty. Footnotes go to the bottom of the page that has their number;
 * very long ones go on at the bottom of the next page.
 */

import type { FlowItem, LineBox } from './layout.js';
import type { Note } from './notes.js';
import { COLORS } from './text.js';

export interface Placed {
  line: LineBox;
  /** From the top of the content area. */
  top: number;
  /** The space above it, kept when lines move to the next page together. */
  gap: number;
  /** A table header row repeated at the top of a page. */
  repeat?: boolean;
}

/** Where footnotes are drawn, and the space between the text and them. */
export interface NoteArea {
  x: number;
  width: number;
  gap: number;
}

const EPSILON = 0.01;
/** The part of a page that notes may take from the text; longer ones go on on the next page. */
const MOST_NOTES = 0.4;

export function paginate(items: FlowItem[], height: number, area: NoteArea = { x: 0, width: 0, gap: 0 }): Placed[][] {
  const pages: Placed[][] = [];
  let current: Placed[] = [];
  let y = 0;
  let pendingGap = 0;
  let breakPending = false;
  /** Note lines the pages before had no room for. */
  let carried: Note['lines'] = [];

  const notesOf = (lines: LineBox[]) => lines.flatMap((line) => line.notes ?? []).flatMap((note) => note.lines);
  const tall = (lines: Note['lines']) => lines.reduce((total, { line, gap }) => total + gap + line.height, 0);
  let currentNotes = 0;
  /** Room the notes of this page take, with those of `line` if it is added. */
  const reserved = (line?: LineBox) => {
    const total = currentNotes + tall(carried) + (line?.notes ? tall(notesOf([line])) : 0);
    return total > 0 ? Math.min(total, height * MOST_NOTES) + area.gap : 0;
  };

  /** Put the notes of the page at its bottom, as many as fit. */
  const placeNotes = () => {
    const lines = [...carried, ...notesOf(current.filter((placed) => !placed.repeat).map((placed) => placed.line))];
    carried = [];
    if (!lines.length) return;
    const room = height - y - area.gap;
    let used = 0;
    let count = 0;
    while (count < lines.length && used + lines[count].gap + lines[count].line.height <= room + EPSILON) {
      used += lines[count].gap + lines[count].line.height;
      count += 1;
    }
    // A page that is only notes always takes some, however little fits.
    if (!count && !current.length) count = 1;
    carried = lines.slice(count);
    if (!count) return;
    let top = height - used;
    const rule: LineBox = {
      kind: 'line',
      height: 0.5,
      baseline: 0,
      keepWithNext: true,
      frames: [],
      draw(canvas, at) {
        canvas.artifact(() => canvas.fillRect(area.x, at, area.width / 3, 0.5, COLORS.rule));
      },
    };
    current.push({ line: rule, top: top - area.gap * 0.3, gap: 0 });
    for (const { line, gap } of lines.slice(0, count)) {
      current.push({ line, top: top + gap, gap });
      top += gap + line.height;
    }
  };

  /** A table row starting a page gets its table's header rows above it. */
  const repeatHeader = (line: LineBox) => {
    for (const header of line.header ?? []) {
      current.push({ line: header, top: y, gap: 0, repeat: true });
      y += header.height;
    }
  };

  const startPage = (carry: Placed[] = []) => {
    if (current.length) {
      placeNotes();
      pages.push(current);
    }
    current = [];
    currentNotes = 0;
    y = 0;
    carry = carry.filter((placed) => !placed.repeat);
    if (carry.length) repeatHeader(carry[0].line);
    carry.forEach((placed, index) => {
      const gap = index === 0 ? 0 : placed.gap;
      current.push({ line: placed.line, top: y + gap, gap });
      y += gap + placed.line.height;
      currentNotes += tall(notesOf([placed.line]));
    });
  };

  const fits = (line: LineBox) => y + (current.length ? pendingGap : 0) + line.height + reserved(line) <= height + EPSILON;

  const place = (line: LineBox) => {
    if (!current.length) repeatHeader(line);
    const gap = current.length ? pendingGap : 0;
    current.push({ line, top: y + gap, gap });
    y += gap + line.height;
    currentNotes += tall(notesOf([line]));
    pendingGap = 0;
  };

  for (const item of items) {
    if (item.kind === 'gap') {
      if (current.length) pendingGap = Math.max(pendingGap, item.size);
      continue;
    }
    if (item.kind === 'break') {
      // A break on an empty page (the start of the document, or two in a row) adds no blank page.
      if (current.length) breakPending = true;
      continue;
    }
    if (breakPending) {
      startPage();
      breakPending = false;
      pendingGap = 0;
    }
    if (!current.length || fits(item)) {
      place(item);
      continue;
    }
    let keepFrom = current.length;
    while (keepFrom > 0 && (current[keepFrom - 1].line.keepWithNext || current[keepFrom - 1].repeat)) keepFrom -= 1;
    const carry = keepFrom > 0 ? current.splice(keepFrom) : [];
    // The space the moved lines leave is the notes'.
    const last = current[current.length - 1];
    if (last) y = last.top + last.line.height;
    startPage(carry);
    // Lines kept together may still not fit with this one; then the page breaks here after all.
    if (current.length && !fits(item)) startPage();
    place(item);
  }
  if (current.length) startPage();
  while (carried.length) {
    placeNotes();
    pages.push(current);
    current = [];
  }
  return pages;
}
