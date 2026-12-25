import { normalize, type Block, type Doc, type Inline } from '../../rich-text-convert/src/ast';
import { readBlocks } from '../../rich-text-convert/src/formats/html';
import { Report } from '../../rich-text-convert/src/report';
import { acceptChanges } from './changes';
import { parseHtml, type HtmlElement, type HtmlNode } from './html';

export type FileFormat = 'word' | 'pdf' | 'markdown';

export interface Prepared {
  doc: Doc;
  /** The first heading. */
  title: string;
  warnings: string[];
}

const TEXT_BLOCK = /^(p|h[1-6])$/;
/** An address that runs something when it is opened. */
const RUNS = /^(?:javascript|vbscript|data):/i;
/** More columns than this leave a PDF page a few letters for each. */
const MANY_COLUMNS = 12;
const MEDIA = new Set(['iframe', 'video', 'audio', 'embed', 'object']);
const HOLDS_BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'blockquote', 'pre', 'div', 'figure', 'hr']);

const isElement = (node: HtmlNode): node is HtmlElement => typeof node !== 'string';
const element = (tag: string, children: HtmlNode[], attrs: Record<string, string> = {}): HtmlElement => ({ tag, attrs, children });
const count = (total: number, one: string, many: string) => (total === 1 ? `1 ${one}` : `${total} ${many}`);

function walk(node: HtmlElement, visit: (node: HtmlElement) => void): void {
  visit(node);
  for (const child of node.children) if (isElement(child)) walk(child, visit);
}

const textOf = (node: HtmlNode): string => (isElement(node) ? node.children.map(textOf).join('') : node);

/** Links inside the document go to a paragraph or heading in a file, so a target within one is moved to it. */
function moveTargets(root: HtmlElement): void {
  const links = new Map<string, HtmlElement[]>();
  walk(root, (node) => {
    const href = node.tag === 'a' ? node.attrs.href : undefined;
    if (!href || href[0] !== '#' || href.length < 2) return;
    let id = href.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Not encoded: as it is.
    }
    links.set(id, [...(links.get(id) ?? []), node]);
  });
  if (!links.size) return;

  const found = new Set<string>();
  const firstText = (node: HtmlElement): HtmlElement | undefined => {
    for (const child of node.children) {
      if (!isElement(child)) continue;
      const block = TEXT_BLOCK.test(child.tag) ? child : firstText(child);
      if (block) return block;
    }
    return undefined;
  };
  const visit = (node: HtmlElement, inside: HtmlElement | undefined) => {
    const block = TEXT_BLOCK.test(node.tag) ? node : inside;
    const id = node.attrs.id || (node.tag === 'a' && node.attrs.name) || '';
    if (id && links.has(id) && !found.has(id)) {
      found.add(id);
      let target = block;
      let holder: HtmlElement | undefined = /^(li|div|td|th)$/.test(node.tag) ? node : undefined;
      while (!target && holder) {
        const at = holder.children.findIndex((child) => isElement(child) && HOLDS_BLOCKS.has(child.tag));
        const own = holder.children.slice(0, at < 0 ? undefined : at);
        const next: HtmlNode | undefined = holder.children[at];
        if (own.some((child) => textOf(child).trim())) {
          target = element('p', own);
          holder.children.splice(0, own.length, target);
        }
        holder = next && isElement(next) && next.tag === 'div' ? next : undefined;
      }
      target = target ?? firstText(node);
      if (target && target !== node) {
        if (target.attrs.id) links.get(id)!.forEach((link) => (link.attrs.href = `#${target!.attrs.id}`));
        else target.attrs.id = id;
      }
    }
    for (const child of [...node.children]) if (isElement(child)) visit(child, block);
  };
  visit(root, undefined);
}

/** A space with no width stands for a blank line. */
const BLANK = '\u200b';

const isBlankLine = (node: HtmlElement): boolean => {
  let breaks = 0;
  let other = false;
  walk(node, ({ tag }) => {
    if (tag === 'br') breaks += 1;
    else if (tag === 'img' || tag === 'input') other = true;
  });
  return breaks === 1 && !other && !textOf(node).trim();
};

/** The document as a file can hold it. */
export function prepare(html: string, format: FileFormat): Prepared {
  // Nothing saved yet is an empty document. Control characters come with pasted text, and no file can show them.
  // eslint-disable-next-line no-control-regex
  const parsed = parseHtml((html ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, ''));
  const report = new Report();
  const found = { suggestions: 0, formulas: 0, linked: 0, dropped: 0, scripts: 0, pictures: 0, wide: false, numbering: false, indent: false, line: false, rtl: false, comments: false };

  walk(parsed, (node) => {
    if (node.attrs['data-track-change']) found.suggestions += 1;
  });
  const root = found.suggestions ? acceptChanges(parsed) : parsed;

  const visit = (node: HtmlElement, inText: boolean): HtmlNode[] => {
    const { attrs } = node;
    if (attrs['data-math-formula'] !== undefined) {
      found.formulas += 1;
      const source = attrs['data-math-formula'];
      const text = attrs['data-math-format'] === 'mathml' ? textOf(parseHtml(source)) : source;
      return [element(HOLDS_BLOCKS.has(node.tag) ? 'p' : 'span', [text.replace(/\s+/g, ' ').trim()])];
    }
    if (MEDIA.has(node.tag)) {
      const source = node.children.find((child): child is HtmlElement => isElement(child) && child.tag === 'source');
      const address = attrs.src || attrs.data || source?.attrs.src || '';
      if (!/^https?:/i.test(address)) {
        found.dropped += 1;
        return [];
      }
      found.linked += 1;
      const link = element('a', [attrs.title || address], { href: address });
      return [inText ? link : element('p', [link])];
    }
    if (node.tag === 'img' && !attrs.src?.trim()) {
      found.pictures += 1;
      const alt = attrs.alt?.trim();
      return alt ? [inText ? alt : element('p', [alt])] : [];
    }
    if (node.tag === 'a' && RUNS.test((attrs.href ?? '').replace(/\s+/g, ''))) {
      found.scripts += 1;
      delete attrs.href;
    }
    if (node.tag === 'tr' && node.children.filter(isElement).reduce((sum, cell) => sum + (Number(cell.attrs.colspan) || 1), 0) > MANY_COLUMNS) found.wide = true;
    if ((node.tag === 'li' && attrs.value) || (node.tag === 'ol' && attrs.type && attrs.type !== '1')) found.numbering = true;
    // The arrow back to the text is for a screen; the number of a footnote becomes a link to it.
    const classes = (attrs.class ?? '').split(/\s+/);
    if (classes.includes('rte-footnote-backref')) return [];
    if (classes.includes('rte-footnote-ref') && attrs['data-footnote-id'] && format !== 'markdown') node.children = [element('a', node.children, { href: `#${attrs['data-footnote-id']}` })];
    const style = attrs.style ?? '';
    if (/(?:^|;)\s*(?:margin-left|padding-left|text-indent)\s*:/i.test(style)) found.indent = true;
    if (/(?:^|;)\s*line-height\s*:/i.test(style)) found.line = true;
    if (attrs.dir === 'rtl') found.rtl = true;
    if (attrs['data-comment-id']) found.comments = true;

    const within = inText || TEXT_BLOCK.test(node.tag);
    node.children = node.children.flatMap((child) => (isElement(child) ? visit(child, within) : [child]));
    // Collapsible sections are written open.
    if (node.tag === 'details') node.tag = 'div';
    if (node.tag === 'summary') return [element('p', [element('strong', node.children)])];
    if (node.tag === 'table') {
      const captions = node.children.filter((child): child is HtmlElement => isElement(child) && child.tag === 'caption');
      if (captions.length) {
        node.children = node.children.filter((child) => !captions.includes(child as HtmlElement));
        return [...captions.map((caption) => element('p', caption.children, caption.attrs)), node];
      }
    }
    return [node];
  };
  root.children = root.children.flatMap((child) => (isElement(child) ? visit(child, false) : [child]));
  moveTargets(root);
  // A blank line somebody typed: the reader skips it, so it is marked first. Markdown has none.
  if (format !== 'markdown' && root.children.length > 1) {
    for (const node of root.children) if (isElement(node) && node.tag === 'p' && isBlankLine(node)) node.children = [BLANK];
  }

  if (found.scripts) report.warn(`${count(found.scripts, 'link that could run a script was', 'links that could run a script were')} written as plain text`);
  if (found.pictures) report.warn(`${count(found.pictures, 'picture has', 'pictures have')} no address: the description was written instead`);
  if (found.wide && format === 'pdf') report.warn('A table has too many columns to read well on the page: a page on its side has more room');
  if (found.numbering) report.warn('Lists are numbered 1, 2, 3: letters, Roman numerals and changed numbers were not kept');
  if (found.suggestions) report.warn(`${count(found.suggestions, 'suggested change was', 'suggested changes were')} written as if accepted`);
  if (found.formulas) report.warn(`${count(found.formulas, 'formula was', 'formulas were')} written as text`);
  if (found.linked) report.warn(`${count(found.linked, 'video, recording or embedded page was', 'videos, recordings or embedded pages were')} written as a link`);
  if (found.dropped) report.warn(`${count(found.dropped, 'video or recording was', 'videos or recordings were')} left out`);
  if (found.indent) report.warn('Paragraph indents were not kept');
  if (found.line) report.warn('Line spacing was not kept');
  if (found.rtl && format === 'word') report.warn('Right-to-left paragraphs start on the left: turn on right-to-left text direction for them in Word');
  if (found.comments && format === 'pdf') report.warn('Comments are not in the PDF');

  const doc = normalize({ type: 'doc', children: readBlocks(root.children, report) });
  for (const block of doc.children) if (block.type === 'paragraph' && block.children.length === 1 && inlineText(block.children) === BLANK) block.children = format === 'pdf' ? [{ type: 'text', text: '\u00a0' }] : [];
  return { doc, title: firstHeading(doc.children), warnings: report.warnings };
}

const inlineText = (inlines: Inline[]) => inlines.map((node) => (node.type === 'text' ? node.text : ' ')).join('').replace(/\s+/g, ' ').trim();

function firstHeading(blocks: Block[]): string {
  for (const block of blocks) if (block.type === 'heading' && block.level < 4 && inlineText(block.children)) return inlineText(block.children);
  return '';
}

/** A name every phone, computer and mail app accepts. */
export function fileName(wanted: string | undefined, title: string, ending: string): string {
  const base = (wanted ?? title)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const bare = base.toLowerCase().endsWith(`.${ending}`) ? base.slice(0, -ending.length - 1) : base;
  const short = Array.from(bare).slice(0, 80).join('').replace(/^[.\s]+|[.\s]+$/g, '');
  return `${short || 'document'}.${ending}`;
}

/** The writers' warnings also tell a developer which option helps: no use to the person who reads them. */
export const forPeople = (warnings: string[]): string[] =>
  Array.from(new Set(warnings.map((warning) => warning.replace('need rasterizeImage to go', 'cannot go').replace(/alt text/g, 'description').replace(/;\s*(?:pass|convert) [^(]*|\s*\(pass [^)]*\)|\.\s*Pass .*$/g, ''))));
