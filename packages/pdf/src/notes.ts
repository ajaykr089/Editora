/**
 * Footnotes. A document holds its notes as a list at the end, and numbers in the text that link to them. On paper a note
 * belongs at the bottom of the page its number is on: the line with the number carries the note, and pagination keeps
 * room for it.
 */

import type { Block, Doc, Inline, Link, ListItemNode, ListNode } from './ast.js';
import type { LineBox } from './layout.js';
import type { StructElem } from './structure.js';

/** A note as laid out for the bottom of a page. */
export interface Note {
  id: string;
  /** Its lines, each with the space above it. */
  lines: Array<{ line: LineBox; gap: number }>;
}

/** Where a link inside the document goes: `#a%20b` to `a b`. */
export function targetOf(href: string): string {
  const target = href.slice(1);
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

interface Entry {
  item: ListItemNode;
  label: string;
}

export class Notes {
  private entries = new Map<string, Entry>();
  private laidOut = new Map<string, Note>();
  /** Lays out a note as part of `owner`, the paragraph its number is in. */
  layout?: (id: string, label: string, item: ListItemNode, owner: StructElem) => Note;

  constructor(doc: Doc, label: (list: ListNode, index: number) => string) {
    const linked = new Set<string>();
    const inlines = (nodes: Inline[]) => {
      for (const node of nodes) if (node.type === 'text' && node.link?.href.startsWith('#')) linked.add(targetOf(node.link.href));
    };
    const lists: ListNode[] = [];
    const visit = (blocks: Block[]) => {
      for (const block of blocks) {
        if (block.type === 'paragraph' || block.type === 'heading') inlines(block.children);
        else if (block.type === 'blockquote') visit(block.children);
        else if (block.type === 'table') for (const row of block.rows) for (const cell of row.cells) visit(cell.children);
        else if (block.type === 'list') {
          // A note that only another note links to stays in the list.
          if (block.role === 'footnotes') lists.push(block);
          else for (const item of block.items) visit(item.children);
        }
      }
    };
    visit(doc.children);
    for (const list of lists) {
      list.items.forEach((item, index) => {
        const first = item.children[0];
        const id = first?.type === 'paragraph' ? first.id : undefined;
        if (id && linked.has(id) && !this.entries.has(id)) this.entries.set(id, { item, label: label(list, index) });
      });
    }
  }

  /** Whether an item of the list at the end goes to the bottom of a page instead. */
  moved(item: ListItemNode): boolean {
    for (const entry of this.entries.values()) if (entry.item === item) return true;
    return false;
  }

  /** The note a link goes to, the first time one does. */
  take(link: Link | undefined, owner: StructElem): Note | undefined {
    if (!link?.href.startsWith('#') || !this.layout) return undefined;
    const id = targetOf(link.href);
    const entry = this.entries.get(id);
    if (!entry || this.laidOut.has(id)) return undefined;
    const note = this.layout(id, entry.label, entry.item, owner);
    this.laidOut.set(id, note);
    return note;
  }
}
