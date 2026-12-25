import { TRACK_DELETE_SELECTOR } from '../../shared/trackChangesMarkup';

export const TOC_SELECTOR = '.rte-toc[data-type="toc"]';

export interface TocEntry {
  /** The heading's id: what a link to it needs. */
  id: string;
  /** The heading as text, on one line. */
  text: string;
  level: number;
  element: HTMLElement;
}

export interface TocEntriesOptions {
  /** The deepest heading level to list, 1 to 6. Default 3. */
  depth?: number;
  /** Put before the ids given to headings, for a page where "features" may already be the id of something else. */
  idPrefix?: string;
}

/** Parts of a heading that are not its words: deleted text on show, a footnote's number, a formula's second copy. */
const NOT_TEXT = `${TRACK_DELETE_SELECTOR}, .rte-footnote-ref, .katex-mathml, .rte-anchor, .resize-handle`;

function headingText(heading: Element): string {
  let source = heading;
  if (heading.querySelector(NOT_TEXT)) {
    source = heading.cloneNode(true) as Element;
    source.querySelectorAll(NOT_TEXT).forEach((part) => part.remove());
  }
  return (source.textContent ?? '').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();
}

/** As GitHub, and Editora's Word and PDF writers, name a heading: "What's new?" is `whats-new`. */
const slug = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-');

/**
 * The headings of a document in order. Those without an id get one, and so does a copy of a heading that took the id
 * of the first along, so each entry can be linked to. An id a heading already has is kept: links to it may exist.
 */
export function tableOfContents(root: Element, { depth = 3, idPrefix = '' }: TocEntriesOptions = {}): TocEntry[] {
  const levels = Array.from({ length: Math.min(6, Math.max(1, depth)) }, (_, index) => `h${index + 1}`).join();
  const found = Array.from(root.querySelectorAll<HTMLElement>(levels))
    .filter((element) => !element.closest(`${TOC_SELECTOR}, .rte-track-block[data-track-change="block-delete"]`))
    .map((element) => ({ element, text: headingText(element), level: Number(element.localName[1]) }));

  const listed = new Set<Element>(found.filter(({ text }) => text).map(({ element }) => element));
  const taken = new Set<string>();
  root.querySelectorAll('[id]').forEach((element) => {
    if (!listed.has(element) && !/^H[1-6]$/.test(element.tagName)) taken.add(element.id);
  });

  const entries: TocEntry[] = [];
  const nameless: typeof found = [];
  for (const heading of found) {
    if (!heading.text) continue;
    const { id } = heading.element;
    if (id && !taken.has(id)) taken.add(id);
    else nameless.push(heading);
  }
  for (const { element, text } of nameless) {
    const base = `${idPrefix}${slug(text) || 'section'}`;
    let id = base;
    for (let count = 1; taken.has(id); count += 1) id = `${base}-${count}`;
    taken.add(id);
    element.id = id;
  }
  for (const { element, text, level } of found) {
    if (text) entries.push({ id: element.id, text, level, element });
    // Enter at the start of a heading leaves an empty one above it with the same id, which links would go to.
    else if (element.id && taken.has(element.id)) element.removeAttribute('id');
  }
  return entries;
}

export interface TocLook {
  title: string;
  depth: number;
  numbered: boolean;
  /** Shown in the editor while the document has no headings; never part of a published page. */
  emptyText: string;
}

/** The block for `entries`: a nested list of links, which needs no script and no styles where it is published. */
export function buildToc(entries: ReadonlyArray<Omit<TocEntry, 'element'>>, look: TocLook, name: string): HTMLElement {
  const toc = document.createElement('div');
  toc.className = 'rte-toc';
  toc.setAttribute('data-type', 'toc');
  toc.setAttribute('data-toc-depth', String(look.depth));
  if (look.numbered) toc.setAttribute('data-toc-numbered', 'true');
  toc.setAttribute('role', 'navigation');
  toc.setAttribute('aria-label', look.title || name);
  toc.setAttribute('contenteditable', 'false');
  if (look.title) {
    const title = document.createElement('p');
    title.className = 'rte-toc-title';
    const strong = document.createElement('strong');
    strong.textContent = look.title;
    title.append(strong);
    toc.append(title);
  }
  if (!entries.length) {
    toc.setAttribute('data-toc-empty', look.emptyText);
    return toc;
  }

  const list = () => document.createElement(look.numbered ? 'ol' : 'ul');
  const open = [{ level: entries[0].level, list: toc.appendChild(list()) }];
  for (const { id, text, level } of entries) {
    // Out of every list whose parent entry is not above this heading.
    while (open.length > 1 && level <= open[open.length - 2].level) open.pop();
    const current = open[open.length - 1];
    if (level > current.level && current.list.lastElementChild) {
      open.push({ level, list: current.list.lastElementChild.appendChild(list()) });
    } else {
      current.level = level;
    }
    const link = document.createElement('a');
    link.setAttribute('href', `#${/^[\p{L}\p{M}\p{N}_.:-]+$/u.test(id) ? id : encodeURIComponent(id)}`);
    link.textContent = text;
    const item = document.createElement('li');
    item.append(link);
    open[open.length - 1].list.append(item);
  }
  return toc;
}
