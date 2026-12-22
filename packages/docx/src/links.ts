import type { Block, Inline } from './ast.js';

/** Schemes that run code or point inside the page they came from; never written to a file, never read from one. */
const UNSAFE = /^(javascript|vbscript|data|blob|about):/i;

// Browsers and Word ignore control characters and spaces before (and inside) a scheme, so check without them.
// eslint-disable-next-line no-control-regex
export const isUnsafeHref = (href: string): boolean => UNSAFE.test(href.replace(/[\u0000-\u0020\u007f-\u00a0]/g, ''));

/**
 * Only characters RFC 3986 allows. Word calls a file damaged when a link target is not a valid URI, so everything
 * else is percent-encoded, stray percent signs included.
 */
function strictUri(value: string): string {
  const cut = /^([a-z][a-z\d+.-]*:\/\/[^/?#]*)?(.*)$/is.exec(value)!;
  const rest = Array.from(cut[2], (char) => (/[\w\-.~:/?#@!$&'()*+,;=%]/.test(char) ? char : /[\ud800-\udfff]/.test(char) && char.length === 1 ? '' : encodeURIComponent(char))).join('');
  const hash = rest.indexOf('#');
  return (cut[1] ?? '') + rest.replace(/%(?![0-9a-f]{2})/gi, '%25').replace(/#/g, (match, at: number) => (at === hash ? match : '%23'));
}

export type LinkTarget = { url: string; relative?: boolean } | { problem: 'unsafe' | 'invalid' | 'empty' };

/** The target to write for a link: absolute when it can be, always a valid URI. */
export function linkTarget(href: string, baseUrl: string | undefined): LinkTarget {
  const value = href.trim();
  if (!value) return { problem: 'empty' };
  if (isUnsafeHref(value)) return { problem: 'unsafe' };
  const absolute = /^[a-z][a-z\d+.-]*:/i.test(value);
  let url: URL | undefined;
  try {
    url = absolute ? new URL(value) : baseUrl ? new URL(value, baseUrl) : value.startsWith('//') ? new URL(`https:${value}`) : undefined;
  } catch {
    if (absolute) return { problem: 'invalid' };
  }
  if (!url) return { url: strictUri(value), relative: true };
  // Keep a valid address as it was typed; `URL` would add a slash to https://example.com.
  const typed = absolute && strictUri(value) === value && !/[^\u0021-\u007e]/.test(value);
  return { url: typed ? value : strictUri(url.href) };
}

/** GitHub-style heading ids, so `#getting-started` finds the heading "Getting started". */
export const slug = (text: string): string => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

const plain = (inlines: Inline[]) => inlines.map((node) => (node.type === 'text' ? node.text : '')).join('');

/** Word allows 40 characters, starting with a letter or underscore. */
function bookmarkName(id: string, used: Set<string>): string {
  let name = /^[\p{L}_][\p{L}\p{N}_-]{0,39}$/u.test(id) ? id : `_${id.replace(/[^\p{L}\p{N}_-]/gu, '_')}`.slice(0, 34);
  for (let count = 2; used.has(name.toLowerCase()); count += 1) name = `${name.slice(0, 34)}_${count}`;
  used.add(name.toLowerCase());
  return name;
}

export interface Anchors {
  /** `#href` (without the #) -> bookmark name. */
  names: Map<string, string>;
  /** Paragraph or heading -> bookmark names to put on it. */
  marks: Map<Block, string[]>;
}

/** Match links inside the document to the paragraphs they point at: by id, or else by heading text. */
export function collectAnchors(blocks: Block[]): Anchors {
  const wanted = new Set<string>();
  const byId = new Map<string, Block>();
  const bySlug = new Map<string, Block>();
  const link = (href: string | undefined) => {
    if (href?.trim().startsWith('#')) wanted.add(href.trim().slice(1));
  };
  const visit = (list: Block[]) => {
    for (const block of list) {
      if (block.type === 'paragraph' || block.type === 'heading') {
        block.children.forEach((node) => link(node.type === 'break' ? undefined : node.link?.href));
        if (block.id && !byId.has(block.id)) byId.set(block.id, block);
        if (block.type === 'heading') {
          const base = slug(plain(block.children));
          let id = base;
          for (let count = 1; bySlug.has(id); count += 1) id = `${base}-${count}`;
          if (base) bySlug.set(id, block);
        }
      } else if (block.type === 'image') link(block.link?.href);
      else if (block.type === 'blockquote') visit(block.children);
      else if (block.type === 'list') block.items.forEach((item) => visit(item.children));
      else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => visit(cell.children)));
    }
  };
  visit(blocks);
  const names = new Map<string, string>();
  const marks = new Map<Block, string[]>();
  const used = new Set<string>();
  for (const id of wanted) {
    let decoded = id;
    try {
      decoded = decodeURIComponent(id);
    } catch {
      // Not percent-encoded.
    }
    const target = byId.get(id) ?? byId.get(decoded) ?? bySlug.get(decoded.toLowerCase());
    if (!target) continue;
    const name = bookmarkName(decoded, used);
    names.set(id, name);
    marks.set(target, [...(marks.get(target) ?? []), name]);
  }
  return { names, marks };
}
