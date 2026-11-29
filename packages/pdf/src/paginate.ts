/**
 * Stack line boxes onto pages. Gaps between blocks collapse to the largest
 * one and disappear at the top and bottom of a page. When a line does not fit,
 * the lines before it that must stay with it (headings, the first and last two
 * lines of a paragraph) move to the next page too, unless that would leave the
 * page empty.
 */

import type { FlowItem, LineBox } from './layout.js';

export interface Placed {
  line: LineBox;
  /** From the top of the content area. */
  top: number;
  /** The space above it, kept when lines move to the next page together. */
  gap: number;
  /** A table header row repeated at the top of a page. */
  repeat?: boolean;
}

const EPSILON = 0.01;

export function paginate(items: FlowItem[], height: number): Placed[][] {
  const pages: Placed[][] = [];
  let current: Placed[] = [];
  let y = 0;
  let pendingGap = 0;
  let breakPending = false;

  /** A table row starting a page gets its table's header rows above it. */
  const repeatHeader = (line: LineBox) => {
    for (const header of line.header ?? []) {
      current.push({ line: header, top: y, gap: 0, repeat: true });
      y += header.height;
    }
  };

  const startPage = (carry: Placed[] = []) => {
    if (current.length) pages.push(current);
    current = [];
    y = 0;
    carry = carry.filter((placed) => !placed.repeat);
    if (carry.length) repeatHeader(carry[0].line);
    carry.forEach((placed, index) => {
      const gap = index === 0 ? 0 : placed.gap;
      current.push({ line: placed.line, top: y + gap, gap });
      y += gap + placed.line.height;
    });
  };

  const fits = (line: LineBox) => y + (current.length ? pendingGap : 0) + line.height <= height + EPSILON;

  const place = (line: LineBox) => {
    if (!current.length) repeatHeader(line);
    const gap = current.length ? pendingGap : 0;
    current.push({ line, top: y + gap, gap });
    y += gap + line.height;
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
    startPage(carry);
    // Lines kept together may still not fit with this one; then the page breaks here after all.
    if (current.length && !fits(item)) startPage();
    place(item);
  }
  if (current.length) pages.push(current);
  return pages;
}
