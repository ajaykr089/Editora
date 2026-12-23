import { detectSource, type PasteSource } from './detect.js';
import { textToHtml } from './text.js';
import { extractRtfPictures, pictureDataUrl } from './rtf.js';
import { fontSizeInPoints, ownStyle, parseDeclarations, parseStyleSheets, type StyleSheetInfo } from './styles.js';

export interface CleanPasteOptions {
  /** Keep text and highlight colours as inline styles (default false). */
  keepColors?: boolean;
  /** Keep font families and sizes as inline styles (default false). */
  keepFonts?: boolean;
  /** Keep text-align on paragraphs, headings and cells (default true). */
  keepAlignment?: boolean;
  /** Keep tables; when false their cells become paragraphs (default true). */
  keepTables?: boolean;
  /** Keep images (default true). Local-file images (Word's file:/// paths) are always dropped and reported. */
  keepImages?: boolean;
  /** Allow data: URL images (default true). Turn off if your editor uploads them separately. */
  allowDataImages?: boolean;
  /** Keep links (default true). */
  keepLinks?: boolean;
  /** Turn large, short paragraphs into headings when the source styled them by size only (default true). */
  inferHeadings?: boolean;
  /** Make the first table row a header row when every cell in it is bold (default true). */
  detectHeaderRows?: boolean;
  /** Plain text that looks like Markdown becomes headings, lists, tables... (default true). */
  markdown?: boolean;
  /** Markdown task items: ☐ / ☑ glyphs (default) or Editora's checklist markup. */
  taskList?: 'glyph' | 'checklist';
  /** Turn bare URLs in plain text into links (default true). */
  linkify?: boolean;
  /** Return plain text only: formatting is dropped, paragraphs kept (default false). */
  plainText?: boolean;
  /** Parse HTML into a Document. Defaults to the browser's DOMParser; on a server pass one from jsdom or linkedom. */
  parse?: (html: string) => Document;
}

export interface PastedImage {
  src: string;
  alt: string;
  /** `kept`, or why it was removed. */
  status: 'kept' | 'local-file' | 'data-url-blocked' | 'unsafe' | 'images-off';
}

export interface CleanPasteResult {
  /** Clean, semantic HTML to insert. */
  html: string;
  /** The same content as plain text. */
  text: string;
  source: PasteSource;
  /** True when the HTML has no block elements (a phrase pasted mid-sentence). */
  inline: boolean;
  images: PastedImage[];
  /** Human-readable notes about content that could not be kept. */
  warnings: string[];
}

export type PasteInput = string | {
  html?: string | null;
  text?: string | null;
  /**
   * The clipboard's `text/rtf`. Word's HTML points its pictures at local files a page cannot read; its RTF holds
   * the pictures themselves, which then replace those paths.
   */
  rtf?: string | null;
};

const REMOVED_TAGS = new Set([
  'script', 'style', 'meta', 'link', 'title', 'head', 'xml', 'template', 'noscript', 'iframe', 'frame', 'frameset',
  'object', 'embed', 'applet', 'svg', 'math', 'canvas', 'audio', 'video', 'source', 'track', 'picture', 'form',
  'input', 'button', 'select', 'textarea', 'option', 'optgroup', 'datalist', 'dialog', 'base', 'map', 'area',
  'portal', 'slot', 'param',
]);

const BLOCK_TAGS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'thead', 'tbody',
  'tfoot', 'tr', 'td', 'th', 'caption', 'hr', 'figure', 'figcaption', 'div', 'section', 'article', 'header',
  'footer', 'aside', 'nav', 'main', 'dl', 'dt', 'dd', 'address', 'center',
]);

const OUTPUT_TAGS = new Set([
  'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'br', 'strong',
  'em', 'u', 's', 'sub', 'sup', 'mark', 'a', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th',
  'caption', 'span', 'figure', 'figcaption',
]);

const RENAMED: Record<string, string> = {
  b: 'strong', i: 'em', cite: 'em', dfn: 'em', var: 'em', strike: 's', tt: 'code', kbd: 'code', samp: 'code',
  ins: 'u', dt: 'p', dd: 'p', address: 'p', listing: 'pre', xmp: 'pre', plaintext: 'pre',
};

const HEADINGS = /^h[1-6]$/;
const FORMAT_ORDER = ['strong', 'em', 'u', 's', 'sup', 'sub', 'code'] as const;
type FormatTag = (typeof FORMAT_ORDER)[number];

const MONOSPACE = /\b(courier|consolas|menlo|monaco|monospace|source code|roboto mono|fira (?:code|mono)|jetbrains mono|sf mono|lucida console)/i;

const isElement = (node: Node | null): node is Element => node?.nodeType === 1;
const tagOf = (node: Node) => (node as Element).tagName.toLowerCase();

function unwrap(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  element.remove();
}

function rename(element: Element, tag: string): Element {
  const replacement = element.ownerDocument.createElement(tag);
  for (const attribute of Array.from(element.attributes)) {
    try {
      replacement.setAttribute(attribute.name, attribute.value);
    } catch {
      // Namespaced or malformed attribute names: drop them.
    }
  }
  while (element.firstChild) replacement.appendChild(element.firstChild);
  element.replaceWith(replacement);
  return replacement;
}

function wrapChildren(element: Element, tag: string): Element {
  const wrapper = element.ownerDocument.createElement(tag);
  while (element.firstChild) wrapper.appendChild(element.firstChild);
  element.appendChild(wrapper);
  return wrapper;
}

function hasVisibleContent(element: Element): boolean {
  return (element.textContent ?? '').replace(/[\s\u00a0\u200b]/g, '') !== '' || element.querySelector('img,hr,table') !== null;
}

function defaultParse(html: string): Document {
  if (typeof DOMParser === 'undefined') {
    throw new Error('cleanPaste: no DOMParser here. Pass `parse` (for example from jsdom or linkedom) to run on a server.');
  }
  return new DOMParser().parseFromString(html, 'text/html');
}

/** Clean clipboard content into semantic HTML. */
export function cleanPaste(input: PasteInput, options: CleanPasteOptions = {}): CleanPasteResult {
  const html = typeof input === 'string' ? input : input.html ?? '';
  const text = typeof input === 'string' ? '' : input.text ?? '';

  if (!html.trim()) {
    // Text needs no HTML parser, so this path also runs on a server without `parse`.
    const converted = textToHtml(text, { markdown: options.markdown !== false && !options.plainText, linkify: options.linkify !== false && !options.plainText, taskList: options.taskList });
    return {
      html: converted.html,
      text: text.replace(/\r\n?/g, '\n').trim(),
      source: converted.markdown ? 'markdown' : 'plain',
      inline: !/^<(p|h[1-6]|ul|ol|pre|blockquote|table|hr)\b/.test(converted.html),
      images: [],
      warnings: [],
    };
  }

  const doc = (options.parse ?? defaultParse)(html);
  const root = doc.body;
  const source = detectSource(html);
  const sheet = parseStyleSheets(doc);
  const warnings: string[] = [];
  const images: PastedImage[] = [];

  if (source === 'vscode') {
    const pre = doc.createElement('pre');
    const code = doc.createElement('code');
    code.textContent = codeText(root);
    pre.appendChild(code);
    root.replaceChildren(pre);
    return finish(root.innerHTML, source, images, warnings, options, doc);
  }

  const rtf = typeof input === 'string' ? '' : input.rtf ?? '';
  if (rtf) restoreWordPictures(root, rtf, warnings);
  removeComments(root);
  removeJunk(root, sheet);
  convertWordLists(root, sheet);
  root.querySelectorAll('[style*="mso-list" i]').forEach((element) => {
    if (/mso-list:\s*ignore/i.test(element.getAttribute('style') ?? '')) element.remove();
  });
  unwrapGoogleDocs(root);
  if (options.inferHeadings !== false) inferHeadings(root, sheet, source);
  applyFormatting(root, sheet, options);
  renameTags(root, source);
  normalizeDivs(root);
  normalizeLists(root);
  renumberAfterHolders(root);
  if (options.keepTables === false) flattenTables(root);
  else cleanTables(root, options);
  sanitize(root, options, images, warnings);
  normalizeWhitespace(root);
  removeEmpty(root);
  mergeAdjacent(root);
  tidyHeadings(root);
  wrapLooseInline(root);

  const localImages = images.filter((image) => image.status === 'local-file').length;
  if (localImages > 0) {
    warnings.push(
      `${localImages} image${localImages === 1 ? '' : 's'} pointed at files on the author's computer and could not be pasted. Copy ${localImages === 1 ? 'it' : 'them'} separately.`,
    );
  }

  return finish(root.innerHTML, source, images, warnings, options, doc);
}

function finish(
  html: string,
  source: PasteSource,
  images: PastedImage[],
  warnings: string[],
  options: CleanPasteOptions,
  doc?: Document,
): CleanPasteResult {
  const container = (doc ?? (options.parse ?? defaultParse)('')).createElement('div');
  container.innerHTML = html;
  const plain = blockText(container).replace(/\n{3,}/g, '\n\n').trim();
  const inline = !Array.from(container.querySelectorAll('*')).some((element) => BLOCK_TAGS.has(tagOf(element)));

  if (options.plainText) {
    const plainHtml = textToHtml(plain, { markdown: false, linkify: false }).html;
    return { html: plainHtml, text: plain, source, inline: !plain.includes('\n'), images: [], warnings };
  }
  return { html: html.trim(), text: plain, source, inline, images, warnings };
}

// ---- removal ----------------------------------------------------------------

const LOCAL_SOURCE = /^(file:|cid:|ms-|webkit-fake-url:)|^[a-z]:\\/i;

/**
 * Gives Word's pictures their data from the RTF copy. Word's HTML has an <img> per picture (or, in some browsers,
 * only the VML shape), and an <img> for each drawing (shapes, text boxes) that has no picture data: those go, then
 * the pictures and the RTF's are matched in order. When the counts differ nothing is matched, rather than giving a
 * picture another's data.
 */
function restoreWordPictures(root: Element, rtf: string, warnings: string[]): void {
  const doc = root.ownerDocument;
  const pictureShapes = new Map<string, { src: string; width: string | null; height: string | null }>();
  const shapeComments: Array<{ comment: Comment; ids: string[] }> = [];
  const walker = doc.createTreeWalker(root, 128 /* NodeFilter.SHOW_COMMENT */);
  while (walker.nextNode()) {
    const comment = walker.currentNode as Comment;
    const data = comment.data;
    if (!/^\[if gte vml 1\]/i.test(data)) continue;
    const ids: string[] = [];
    const shapes = /<v:shape\b([^>]*)>([\s\S]*?)<\/v:shape>/gi;
    let shape: RegExpExecArray | null;
    while ((shape = shapes.exec(data))) {
      const id = shape[1].match(/\bid="([^"]+)"/i)?.[1];
      const image = shape[2].match(/<v:imagedata\b[^>]*\bsrc="([^"]+)"/i)?.[1];
      if (!id || !image) continue;
      const style = shape[1].match(/\bstyle='([^']*)'|\bstyle="([^"]*)"/i);
      const css = style ? style[1] ?? style[2] : '';
      pictureShapes.set(id, { src: image, width: shapeSize(css, 'width'), height: shapeSize(css, 'height') });
      ids.push(id);
    }
    if (ids.length) shapeComments.push({ comment, ids });
  }
  // Without conditional comments (Chrome drops them) the VML is in the document as elements.
  const shapeElements: Array<{ shape: Element; id: string }> = [];
  Array.from(root.getElementsByTagName('v:shape')).forEach((shape) => {
    const id = shape.getAttribute('id');
    const image = shape.getElementsByTagName('v:imagedata')[0]?.getAttribute('src');
    if (!id || !image) return;
    const css = shape.getAttribute('style') ?? '';
    pictureShapes.set(id, { src: image, width: shapeSize(css, 'width'), height: shapeSize(css, 'height') });
    shapeElements.push({ shape, id });
  });

  const shapesOf = (image: Element) => (image.getAttribute('v:shapes') ?? '').split(/\s+/).filter(Boolean);
  const images = Array.from(root.querySelectorAll('img'));
  // A picture shown only as VML (no <img> stands for it): an <img> in its place.
  const shown = new Set(images.flatMap(shapesOf));
  const imageFor = (id: string) => {
    const shape = pictureShapes.get(id)!;
    const image = doc.createElement('img');
    image.setAttribute('src', shape.src);
    if (shape.width) image.setAttribute('width', shape.width);
    if (shape.height) image.setAttribute('height', shape.height);
    image.setAttribute('v:shapes', id);
    return image;
  };
  shapeComments.forEach(({ comment, ids }) => {
    ids.filter((id) => !shown.has(id)).forEach((id) => comment.parentNode?.insertBefore(imageFor(id), comment));
  });
  shapeElements.forEach(({ shape, id }) => {
    if (!shown.has(id)) shape.replaceWith(imageFor(id));
  });

  const local = Array.from(root.querySelectorAll('img')).filter((image) => LOCAL_SOURCE.test((image.getAttribute('src') ?? '').trim()));
  // An <img> drawn for shapes that are not pictures (a group of rectangles, a text box) has no data in the RTF.
  const drawings = local.filter((image) => {
    const ids = shapesOf(image);
    return ids.length > 0 && pictureShapes.size > 0 && !ids.some((id) => pictureShapes.has(id));
  });
  drawings.forEach((image) => image.remove());
  if (!local.some((image) => !drawings.includes(image))) return;
  // The RTF has every Word picture, also those the HTML already carries as data: all of them line up in order.
  const pictures = Array.from(root.querySelectorAll('img')).filter((image) =>
    LOCAL_SOURCE.test((image.getAttribute('src') ?? '').trim()) || shapesOf(image).some((id) => pictureShapes.has(id)) ||
    image.hasAttribute('v:shapes'));
  const data = extractRtfPictures(rtf);
  if (data.length !== pictures.length) {
    warnings.push(`Word pictures not matched: ${pictures.length} in the HTML, ${data.length} in the RTF.`);
    return;
  }
  pictures.forEach((image, index) => {
    if (!LOCAL_SOURCE.test((image.getAttribute('src') ?? '').trim())) return;
    const url = pictureDataUrl(data[index]);
    if (url) image.setAttribute('src', url);
  });
}

/** A VML shape's width or height (in points in its style) in pixels. */
function shapeSize(css: string, name: 'width' | 'height'): string | null {
  const value = css.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([\\d.]+)pt`, 'i'))?.[1];
  return value ? String(Math.round(parseFloat(value) * (4 / 3))) : null;
}

function removeComments(root: Element): void {
  const walker = root.ownerDocument.createTreeWalker(root, 128 /* NodeFilter.SHOW_COMMENT */);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((comment) => comment.parentNode?.removeChild(comment));
}

function removeJunk(root: Element, sheet: StyleSheetInfo): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (!root.contains(element)) continue;
    const tag = tagOf(element);
    if (REMOVED_TAGS.has(tag)) {
      element.remove();
      continue;
    }
    if (tag.includes(':')) {
      // Office namespaces: VML shapes go, <o:p> and friends keep their text.
      if (tag.startsWith('v:')) element.remove();
      else unwrap(element);
      continue;
    }
    const style = ownStyle(element, sheet);
    if (style.get('display') === 'none' || style.get('mso-hide') === 'all' || style.get('visibility') === 'hidden') {
      element.remove();
    } else if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') {
      element.remove();
    } else if (tag === 'br' && /Apple-interchange-newline/.test(element.getAttribute('class') ?? '')) {
      element.remove();
    }
  }
}

// ---- Word lists -------------------------------------------------------------

interface WordListItem {
  element: Element;
  list: string;
  level: number;
  ordered: boolean;
  /** Word's number format for the level: decimal, lower-alpha, upper-roman... */
  format: string;
  /** The number or bullet Word shows, as text ("3.", "b)"). */
  marker: string;
  /** A paragraph that carries on the item before it at this level rather than starting one. */
  continuation?: boolean;
}

/** A CSS length in points, or null. */
function lengthInPoints(value: string | undefined): number | null {
  const match = value?.trim().match(/^(-?[\d.]+)(pt|cm|mm|in|px|pc)?$/i);
  if (!match) return null;
  const number = parseFloat(match[1]);
  const unit = (match[2] ?? 'px').toLowerCase();
  const factor = { pt: 1, cm: 28.3465, mm: 2.83465, in: 72, px: 0.75, pc: 12 }[unit] ?? 1;
  return number * factor;
}

function marginLeft(element: Element, sheet: StyleSheetInfo): number | null {
  const style = ownStyle(element, sheet);
  const own = style.get('margin-left');
  if (own !== undefined) return lengthInPoints(own);
  const parts = style.get('margin')?.trim().split(/\s+/);
  if (!parts) return null;
  return lengthInPoints(parts.length === 4 ? parts[3] : parts.length >= 2 ? parts[1] : parts[0]);
}

/** The number a Word list marker shows ("3.", "c)", "iv."), for a list that does not start at one. */
function markerNumber(marker: string, format: string): number | null {
  const text = marker.replace(/[.)(\s]/g, '');
  if (!text) return null;
  if (/^\d+$/.test(text)) return parseInt(text, 10);
  if (/roman/.test(format) && /^[ivxlcdm]+$/i.test(text)) {
    const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
    let total = 0;
    const chars = text.toLowerCase().split('');
    chars.forEach((char, index) => {
      const value = values[char];
      total += index + 1 < chars.length && values[chars[index + 1]] > value ? -value : value;
    });
    return total;
  }
  if (/alpha|letter/.test(format) && /^[a-z]+$/i.test(text)) {
    return text.toLowerCase().split('').reduce((sum, char) => sum * 26 + (char.charCodeAt(0) - 96), 0);
  }
  return null;
}

function wordListInfo(element: Element, sheet: StyleSheetInfo): WordListItem | null {
  const msoList = ownStyle(element, sheet).get('mso-list');
  const match = msoList?.match(/(l\d+)\s+level(\d+)/i);
  if (!match) return null;
  const list = match[1].toLowerCase();
  const level = parseInt(match[2], 10);
  let format = sheet.wordListFormats.get(`${list}:level${level}`);
  if (!format) {
    // No stylesheet (some Mac Word pastes): read the marker Word renders.
    const marker = element.querySelector('[style*="mso-list" i]')?.textContent?.replace(/[\s\u00a0]/g, '') ?? '';
    format = /^[(]?[0-9a-zA-Z]{1,4}[.)]$/.test(marker) ? 'decimal' : 'bullet';
  }
  const marker = Array.from(element.querySelectorAll('[style*="mso-list" i]'))
    .find((candidate) => /mso-list:\s*ignore/i.test(candidate.getAttribute('style') ?? ''))
    ?.textContent?.replace(/[\s\u00a0]/g, '') ?? '';
  return { element, list, level, ordered: format !== 'bullet' && format !== 'image', format, marker };
}

/** Word pastes lists as flat paragraphs tagged `mso-list: l0 level2 lfo1`; rebuild real nested lists. */
function convertWordLists(root: Element, sheet: StyleSheetInfo): void {
  const doc = root.ownerDocument;
  // A numbered heading ("1. Introduction" in a Heading 1 style) stays a heading: making it a list item lost the
  // heading. Its number is kept as text, since the list that numbered it is not kept.
  const headings = new Set<Element>();
  root.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((heading) => {
    if (!wordListInfo(heading, sheet)) return;
    const marker = Array.from(heading.querySelectorAll('[style*="mso-list" i]')).find((element) =>
      /mso-list:\s*ignore/i.test(element.getAttribute('style') ?? ''),
    );
    const number = marker?.textContent?.replace(/[\s\u00a0]+/g, ' ').trim() ?? '';
    if (marker) marker.replaceWith(doc.createTextNode(number && /[0-9a-zA-Z]/.test(number) ? `${number} ` : ''));
    headings.add(heading);
  });

  // Word writes some lists as real <ul>/<ol> whose items still carry mso-list (a list it took from HTML), between
  // list paragraphs. Read back as paragraphs, they nest with the paragraphs around them by their levels.
  Array.from(root.querySelectorAll('ul, ol'))
    .filter((list) => !list.parentElement?.closest('ul, ol'))
    .forEach((list) => {
      const items = Array.from(list.querySelectorAll('li'));
      if (items.length === 0 || !items.every((item) => wordListInfo(item, sheet))) return;
      items.forEach((item) => {
        Array.from(item.querySelectorAll(':scope > ul, :scope > ol')).forEach((nested) => nested.remove());
        const paragraph = doc.createElement('p');
        Array.from(item.attributes).forEach((attribute) => paragraph.setAttribute(attribute.name, attribute.value));
        while (item.firstChild) paragraph.appendChild(item.firstChild);
        list.before(paragraph);
      });
      list.remove();
    });

  const paragraphs = Array.from(root.querySelectorAll('p, h1, h2, h3, h4, h5, h6, div')).filter(
    (element) => !headings.has(element),
  );
  const processed = new Set<Element>();

  for (const first of paragraphs) {
    if (processed.has(first)) continue;
    const firstInfo = wordListInfo(first, sheet);
    if (!firstInfo) continue;

    // Consecutive siblings that are list paragraphs form one run, with the paragraphs indented to an item's text
    // between them: Word's second paragraph of a list item (Shift+Enter is a line; Enter, then removing the number,
    // is a paragraph of the same item).
    const run: WordListItem[] = [firstInfo];
    const margins = new Map<number, number>();
    const noteMargin = (item: WordListItem) => {
      const margin = marginLeft(item.element, sheet);
      if (margin !== null) margins.set(item.level, margin);
    };
    noteMargin(firstInfo);
    processed.add(first);
    let next = nextElementSkippingBlank(first);
    while (next) {
      const info = headings.has(next) ? null : wordListInfo(next, sheet);
      if (info) {
        run.push(info);
        noteMargin(info);
      } else {
        const level = continuationLevel(next, sheet, margins);
        if (level === null) break;
        run.push({ element: next, list: '', level, ordered: false, format: '', marker: '', continuation: true });
      }
      processed.add(next);
      next = nextElementSkippingBlank(next);
    }

    const stack: Array<{ list: Element; level: number; li: Element | null }> = [];
    let topList: Element | null = null;
    for (const item of run) {
      if (item.continuation) {
        while (stack.length > 1 && stack[stack.length - 1].level > item.level) stack.pop();
        const host = stack[stack.length - 1]?.li;
        if (!host) continue;
        const content = Array.from(item.element.childNodes);
        const hasText = content.some((node) => (node.textContent ?? '').replace(/[\s\u00a0]/g, '') || (isElement(node) && node.querySelector('img')));
        // After a nested list the text starts its own line anyway; after text it needs a line break.
        const last = host.lastChild;
        if (!(isElement(last) && /^(ul|ol)$/.test(tagOf(last)))) host.appendChild(doc.createElement('br'));
        if (hasText) content.forEach((node) => host.appendChild(node));
        item.element.remove();
        continue;
      }
      const tag = item.ordered ? 'ol' : 'ul';
      while (stack.length > 0 && stack[stack.length - 1].level > item.level) stack.pop();
      let current = stack[stack.length - 1];
      if (current && current.level === item.level && tagOf(current.list) !== tag) {
        // Same depth, different list type: close it and start a new list.
        stack.pop();
        current = stack[stack.length - 1];
      }
      if (!current || current.level < item.level) {
        // A level Word skipped (level 1 straight to level 3) gets an unnumbered item to hold it, so the depth stays.
        let holder: Element | null = current?.li ?? null;
        if (current) {
          for (let level = current.level + 1; level < item.level; level += 1) {
            const list = doc.createElement(tag);
            const li = doc.createElement('li');
            li.setAttribute('data-paste-style', HOLDER_STYLE);
            list.appendChild(li);
            if (holder) holder.appendChild(list);
            else current.list.appendChild(list);
            stack.push({ list, level, li });
            holder = li;
          }
        }
        const list = doc.createElement(tag);
        if (holder) holder.appendChild(list);
        else if (current) current.list.appendChild(list);
        else if (topList) topList.after(list);
        else item.element.before(list);
        if (!current) topList = list;
        stack.push({ list, level: item.level, li: null });
        current = stack[stack.length - 1];
        // A numbered list that carries on from an earlier one (after a paragraph between them) keeps its numbers.
        const number = item.ordered ? markerNumber(item.marker, item.format) : null;
        if (number !== null && number > 1) list.setAttribute('start', String(number));
      }
      const li = doc.createElement('li');
      while (item.element.firstChild) li.appendChild(item.element.firstChild);
      current.list.appendChild(li);
      current.li = li;
      item.element.remove();
    }
  }
}

/** The list level whose item text `element` lines up with, when it is a paragraph inside a list item. */
function continuationLevel(element: Element, sheet: StyleSheetInfo, margins: Map<number, number>): number | null {
  if (!/^(p|div)$/.test(tagOf(element))) return null;
  const listClass = /MsoListParagraph/i.test(element.getAttribute('class') ?? '');
  const ownMargin = /margin-left/i.test(element.getAttribute('style') ?? '');
  if (!listClass && !ownMargin) return null;
  const margin = marginLeft(element, sheet);
  if (margin === null || (!listClass && margin <= 0)) return null;
  let found: number | null = null;
  margins.forEach((itemMargin, level) => {
    if (Math.abs(itemMargin - margin) < 0.6 && (found === null || level > found)) found = level;
  });
  return found;
}

function nextElementSkippingBlank(element: Element): Element | null {
  let node = element.nextSibling;
  // Blank text, and the empty inline elements Word leaves between paragraphs (bookmark ends).
  while (
    node &&
    ((node.nodeType === 3 && !(node.textContent ?? '').trim()) ||
      (isElement(node) && /^(span|a|o:p|font)$/.test(tagOf(node)) && !(node.textContent ?? '').trim() && !node.querySelector('img')))
  ) {
    node = node.nextSibling;
  }
  return isElement(node) ? node : null;
}

// ---- Google Docs --------------------------------------------------------------

function unwrapGoogleDocs(root: Element): void {
  // The whole paste is wrapped in <b style="font-weight:normal" id="docs-internal-guid-...">.
  // Only a font-weight of its own: Word's bold carries `mso-bidi-font-weight:normal`, which is still bold.
  root.querySelectorAll('b[id^="docs-internal-guid"], b[style]').forEach((element) => {
    const weight = element.id.startsWith('docs-internal-guid')
      ? 'normal'
      : parseDeclarations(element.getAttribute('style') ?? '').get('font-weight');
    if (weight && /^(normal|[1-4]00)$/i.test(weight.trim())) unwrap(element);
  });
  root.querySelectorAll('[id^="docs-internal-guid"]').forEach((element) => element.removeAttribute('id'));
  // Links are rewritten to https://www.google.com/url?q=<real url>&sa=...
  root.querySelectorAll('a[href]').forEach((link) => {
    const href = link.getAttribute('href') ?? '';
    const match = href.match(/^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?(.*)$/i);
    if (!match) return;
    const target = new URLSearchParams(match[1].replace(/&amp;/g, '&')).get('q');
    if (target) link.setAttribute('href', target);
  });
}

// ---- headings ---------------------------------------------------------------

function dominantFontSize(block: Element, sheet: StyleSheetInfo): number | null {
  const sizes = new Map<number, number>();
  const walker = block.ownerDocument.createTreeWalker(block, 4 /* SHOW_TEXT */);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const length = (node.textContent ?? '').trim().length;
    if (!length) continue;
    let size: number | null = null;
    for (let element = node.parentElement; element && size === null; element = element === block ? null : element.parentElement) {
      size = fontSizeInPoints(ownStyle(element, sheet).get('font-size'));
    }
    if (size !== null) sizes.set(size, (sizes.get(size) ?? 0) + length);
  }
  let best: number | null = null;
  sizes.forEach((count, size) => {
    if (best === null || count > (sizes.get(best) ?? 0)) best = size;
  });
  return best;
}

/** Sources that style headings by size only (Pages, TextEdit, a Google Docs "Title") get real headings. */
function inferHeadings(root: Element, sheet: StyleSheetInfo, source: string): void {
  root.querySelectorAll('p.MsoTitle, p.msotitle').forEach((title) => rename(title, 'h1'));
  root.querySelectorAll('p.MsoSubtitle, p.msosubtitle').forEach((subtitle) => rename(subtitle, 'h2'));

  const paragraphs = Array.from(root.querySelectorAll('p, div')).filter(
    (block) => !block.closest('li, td, th, table') && !block.querySelector('p, div, ul, ol, table') && hasVisibleContent(block),
  );
  const measured = paragraphs.map((block) => ({ block, size: dominantFontSize(block, sheet), length: (block.textContent ?? '').trim().length }));
  const weights = new Map<number, number>();
  measured.forEach(({ size, length }) => size !== null && weights.set(size, (weights.get(size) ?? 0) + length));
  let body: number | null = null;
  weights.forEach((weight, size) => {
    if (body === null || weight > (weights.get(body) ?? 0)) body = size;
  });
  if (body === null) return;

  for (const { block, size, length } of measured) {
    if (size === null || length > 160 || /[.!?:;,]$/.test((block.textContent ?? '').trim())) continue;
    // Word writes its heading styles as <h1>-<h6>. A paragraph in Word's default size (from its Normal style) is body
    // text, even when most of the copy is set smaller by hand; only a size set by hand can make a heading.
    if (source === 'word' && !block.matches('[style*="font-size" i]') && !block.querySelector('[style*="font-size" i]')) continue;
    const ratio = size / body;
    const level = ratio >= 1.8 ? 1 : ratio >= 1.4 ? 2 : ratio >= 1.15 ? 3 : 0;
    if (level) rename(block, `h${level}`);
  }
}

// ---- formatting from styles -----------------------------------------------------

function formatsFor(element: Element, style: Map<string, string>): Set<FormatTag> {
  const formats = new Set<FormatTag>();
  const tag = tagOf(element);
  const weight = style.get('font-weight');
  if (weight && (/^(bold|bolder)$/i.test(weight) || parseInt(weight, 10) >= 600) && !HEADINGS.test(tag) && tag !== 'th') {
    formats.add('strong');
  }
  if (/^(italic|oblique)/i.test(style.get('font-style') ?? '')) formats.add('em');
  const decoration = `${style.get('text-decoration') ?? ''} ${style.get('text-decoration-line') ?? ''}`;
  if (/underline/i.test(decoration) && !element.closest('a')) formats.add('u');
  if (/line-through/i.test(decoration)) formats.add('s');
  const align = style.get('vertical-align');
  if (align === 'super') formats.add('sup');
  if (align === 'sub') formats.add('sub');
  if (!BLOCK_TAGS.has(tag) && MONOSPACE.test(style.get('font-family') ?? '')) formats.add('code');
  return formats;
}

function applyFormatting(root: Element, sheet: StyleSheetInfo, options: CleanPasteOptions): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const tag = tagOf(element);
    if (['ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'col', 'br', 'img', 'hr'].includes(tag)) continue;
    const style = ownStyle(element, sheet);

    // Remember what survives sanitizing; everything else in `style` goes later.
    const kept: string[] = [];
    const styleAlign = style.get('text-align') ?? '';
    const textAlign = /^(center|right|justify)$/i.test(styleAlign) ? styleAlign : element.getAttribute('align') ?? styleAlign;
    if (options.keepAlignment !== false && BLOCK_TAGS.has(tag) && /^(center|right|justify)$/i.test(textAlign)) {
      kept.push(`text-align: ${textAlign.toLowerCase()}`);
    }
    if (options.keepColors) {
      const color = cssColor(style.get('color'));
      const background = cssColor(style.get('background-color') ?? style.get('background'));
      if (color && !/^(#0{3}(?:0{3})?|black|windowtext|rgb\(0,\s*0,\s*0\))$/i.test(color)) kept.push(`color: ${color}`);
      if (background && !/^(transparent|white|#fff(?:fff)?|rgba?\(.*,\s*0\))$/i.test(background)) {
        kept.push(`background-color: ${background}`);
      }
    }
    if (options.keepFonts) {
      const family = style.get('font-family');
      const size = style.get('font-size');
      if (family && /^[\p{L}\p{N}\s,'"_-]+$/u.test(family)) kept.push(`font-family: ${family.replace(/"/g, "'")}`);
      if (size && /^\d*\.?\d+(?:pt|px|em|rem|%)$/i.test(size)) kept.push(`font-size: ${size}`);
    }
    if (kept.length > 0) element.setAttribute('data-paste-style', kept.join('; '));

    const formats = formatsFor(element, style);
    for (const format of [...FORMAT_ORDER].reverse()) {
      if (!formats.has(format) || tag === format) continue;
      wrapChildren(element, format);
    }
  }
}

const COLOR_VALUE = /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\(\s*[\d.]+%?(?:\s*[,\s/]\s*[\d.]+(?:%|deg)?){2,3}\s*\)|[a-z]{3,20})$/i;

/** A plain colour value, or null: anything else (url(), expressions, keywords like inherit) is dropped. */
function cssColor(value: string | undefined): string | null {
  const color = value?.replace(/\s*!important$/i, '').trim();
  if (!color || !COLOR_VALUE.test(color)) return null;
  if (/^(inherit|initial|unset|revert|auto|none|currentcolor|windowtext|transparent)$/i.test(color)) return null;
  return color;
}

function renameTags(root: Element, source: PasteSource): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const tag = tagOf(element);
    if (tag === 'del') {
      // Word's tracked deletions carry cite="mailto:..."; accept them. Elsewhere <del> is struck text.
      if (source === 'word' || /^mailto:/i.test(element.getAttribute('cite') ?? '')) element.remove();
      else rename(element, 's');
    } else if (tag === 'center') {
      element.setAttribute('data-paste-style', 'text-align: center');
      rename(element, 'div');
    } else if (RENAMED[tag]) {
      rename(element, RENAMED[tag]);
    }
  }
}

// ---- structure ----------------------------------------------------------------

function normalizeDivs(root: Element): void {
  const divs = Array.from(root.querySelectorAll('div, section, article, header, footer, aside, nav, main')).reverse();
  for (const div of divs) {
    const hasBlocks = Array.from(div.children).some((child) => BLOCK_TAGS.has(tagOf(child)));
    if (hasBlocks || div.closest('li, td, th') === null && !hasVisibleContent(div)) unwrap(div);
    else if (div.closest('li, td, th')) unwrap(div);
    else rename(div, 'p');
  }
}

function levelOf(li: Element): number | null {
  const value = li.getAttribute('aria-level') ?? li.getAttribute('data-aria-level');
  const level = value ? parseInt(value, 10) : NaN;
  return Number.isFinite(level) && level > 0 ? level : null;
}

const HOLDER_STYLE = 'list-style-type: none';

/** Items after a marker-less holder item keep the numbers they had: the holder is not counted. */
function renumberAfterHolders(root: Element): void {
  for (const list of Array.from(root.querySelectorAll('ol'))) {
    const start = parseInt(list.getAttribute('start') ?? '1', 10) || 1;
    let shown = 0;
    let holders = 0;
    Array.from(list.children).forEach((child) => {
      if (tagOf(child) !== 'li') return;
      if (child.getAttribute('data-paste-style') === HOLDER_STYLE) {
        holders += 1;
        return;
      }
      if (holders > 0 && !child.hasAttribute('value')) child.setAttribute('value', String(start + shown));
      shown += 1;
    });
  }
}

function normalizeLists(root: Element): void {
  const doc = root.ownerDocument;

  // A list placed directly inside another list (Google Docs, Pages) belongs in the item before it.
  for (const nested of Array.from(root.querySelectorAll('ul > ul, ul > ol, ol > ul, ol > ol'))) {
    let previous = nested.previousElementSibling;
    if (!previous || tagOf(previous) !== 'li') {
      // A level the source skipped: an item with no marker holds the deeper list, so its depth shows.
      previous = doc.createElement('li');
      previous.setAttribute('data-paste-style', HOLDER_STYLE);
      nested.before(previous);
    }
    previous.appendChild(nested);
  }

  // Word for the web gives every item its own list: merge neighbours of the same kind.
  for (const list of Array.from(root.querySelectorAll('ul, ol'))) {
    if (!list.isConnected && !root.contains(list)) continue;
    let next = nextElementSkippingBlank(list);
    while (next && tagOf(next) === tagOf(list) && levelOf(list.querySelector('li') ?? list) !== null) {
      while (next.firstChild) list.appendChild(next.firstChild);
      const after = nextElementSkippingBlank(next);
      next.remove();
      next = after;
    }
  }

  // Flat lists whose items carry aria-level: nest by level.
  for (const list of Array.from(root.querySelectorAll('ul, ol'))) {
    const items = Array.from(list.children).filter((child) => tagOf(child) === 'li');
    const levels = items.map(levelOf);
    if (levels.some((level) => level === null) || new Set(levels).size < 2) continue;
    const stack: Array<{ list: Element; level: number }> = [{ list, level: levels[0]! }];
    items.forEach((item, index) => {
      const level = levels[index]!;
      while (stack.length > 1 && stack[stack.length - 1].level > level) stack.pop();
      const top = stack[stack.length - 1];
      if (level > top.level) {
        const parentItem = top.list.lastElementChild;
        const sublist = doc.createElement(tagOf(list));
        (parentItem && tagOf(parentItem) === 'li' ? parentItem : top.list).appendChild(sublist);
        stack.push({ list: sublist, level });
      }
      stack[stack.length - 1].list.appendChild(item);
    });
  }

  // <li><p>text</p></li> -> <li>text</li> when the item is a single paragraph.
  for (const item of Array.from(root.querySelectorAll('li'))) {
    const paragraphs = Array.from(item.children).filter((child) => tagOf(child) === 'p');
    if (paragraphs.length === 1) unwrap(paragraphs[0]);
  }

  // Loose <li> outside any list.
  for (const item of Array.from(root.querySelectorAll('li'))) {
    const parent = item.parentElement;
    if (parent && !['ul', 'ol'].includes(tagOf(parent))) {
      const list = doc.createElement('ul');
      item.before(list);
      list.appendChild(item);
    }
  }
}

function cleanTables(root: Element, options: CleanPasteOptions): void {
  root.querySelectorAll('colgroup, col').forEach((element) => element.remove());
  for (const cell of Array.from(root.querySelectorAll('td, th'))) {
    const blocks = Array.from(cell.children).filter((child) => tagOf(child) === 'p');
    if (blocks.length === 1 && cell.children.length === 1) unwrap(blocks[0]);
  }
  if (options.detectHeaderRows === false) return;
  for (const table of Array.from(root.querySelectorAll('table'))) {
    if (table.querySelector('th, thead')) continue;
    const rows = Array.from(table.querySelectorAll('tr')).filter((row) => row.closest('table') === table);
    if (rows.length < 2) continue;
    const cells = Array.from(rows[0].children);
    const allBold = cells.length > 0 && cells.every((cell) => {
      const text = (cell.textContent ?? '').trim();
      if (!text) return false;
      const bold = Array.from(cell.querySelectorAll('strong, b')).map((strong) => strong.textContent ?? '').join('').trim();
      return bold === text;
    });
    if (!allBold) continue;
    const thead = table.ownerDocument.createElement('thead');
    const section = rows[0].parentElement!;
    table.insertBefore(thead, section === table ? rows[0] : section);
    thead.appendChild(rows[0]);
    for (const cell of cells) {
      cell.querySelectorAll('strong, b').forEach(unwrap);
      rename(cell, 'th');
    }
  }
}

function flattenTables(root: Element): void {
  for (const table of Array.from(root.querySelectorAll('table')).reverse()) {
    const fragment = table.ownerDocument.createDocumentFragment();
    for (const row of Array.from(table.querySelectorAll('tr'))) {
      const paragraph = table.ownerDocument.createElement('p');
      Array.from(row.children).forEach((cell, index) => {
        if (index > 0) paragraph.appendChild(table.ownerDocument.createTextNode(' — '));
        while (cell.firstChild) paragraph.appendChild(cell.firstChild);
      });
      fragment.appendChild(paragraph);
    }
    table.replaceWith(fragment);
  }
}

// ---- sanitizing -------------------------------------------------------------------

const SAFE_LINK = /^(https?:|mailto:|tel:|#)/i;
const DATA_IMAGE = /^data:image\/(png|gif|jpe?g|webp|avif);base64,[a-z0-9+/=\s]+$/i;

function safeUrl(value: string): string | null {
  const url = value.trim().replace(/[\u0000-\u001f\u007f]/g, '');
  if (!url) return null;
  if (SAFE_LINK.test(url)) return url;
  // Relative links have no meaning outside the page they were copied from, but are harmless.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//')) return url;
  return null;
}

function sanitize(root: Element, options: CleanPasteOptions, images: PastedImage[], warnings: string[]): void {
  // Deepest first, so unwrapping never skips a descendant.
  const elements = Array.from(root.querySelectorAll('*')).reverse();
  for (const element of elements) {
    const tag = tagOf(element);
    if (REMOVED_TAGS.has(tag)) {
      element.remove();
      continue;
    }
    if (!OUTPUT_TAGS.has(tag)) {
      unwrap(element);
      continue;
    }

    const keep: Record<string, string> = {};
    const kept = element.getAttribute('data-paste-style');

    if (tag === 'a') {
      const href = options.keepLinks === false ? null : safeUrl(element.getAttribute('href') ?? '');
      if (!href) {
        unwrap(element);
        continue;
      }
      keep.href = href;
      const title = element.getAttribute('title');
      if (title) keep.title = title;
    } else if (tag === 'img') {
      const src = (element.getAttribute('src') ?? '').trim();
      const alt = element.getAttribute('alt') ?? '';
      let status: PastedImage['status'] = 'kept';
      if (options.keepImages === false) status = 'images-off';
      else if (/^(file:|cid:|ms-|webkit-fake-url:)/i.test(src) || /^[a-z]:\\/i.test(src)) status = 'local-file';
      else if (/^data:/i.test(src)) status = options.allowDataImages === false ? 'data-url-blocked' : DATA_IMAGE.test(src) ? 'kept' : 'unsafe';
      else if (!/^(https?:|blob:)/i.test(src) && /^[a-z][a-z0-9+.-]*:/i.test(src)) status = 'unsafe';
      else if (!src) status = 'unsafe';
      images.push({ src, alt, status });
      if (status !== 'kept') {
        element.remove();
        continue;
      }
      keep.src = src;
      if (alt) keep.alt = alt;
      for (const dimension of ['width', 'height']) {
        const value = element.getAttribute(dimension);
        if (value && /^\d{1,5}$/.test(value)) keep[dimension] = value;
      }
    } else if (tag === 'td' || tag === 'th') {
      for (const span of ['colspan', 'rowspan']) {
        const value = element.getAttribute(span);
        if (value && /^\d{1,3}$/.test(value) && value !== '1') keep[span] = value;
      }
    } else if (tag === 'ol') {
      const start = element.getAttribute('start');
      if (start && /^-?\d{1,6}$/.test(start) && start !== '1') keep.start = start;
    } else if (tag === 'li') {
      const value = element.getAttribute('value');
      if (value && /^-?\d{1,6}$/.test(value) && element.parentElement && tagOf(element.parentElement) === 'ol') keep.value = value;
    }
    if (kept && (BLOCK_TAGS.has(tag) || tag === 'span')) keep.style = kept;

    for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name);
    for (const [name, value] of Object.entries(keep)) element.setAttribute(name, value);

    if (tag === 'span' && !element.hasAttribute('style')) unwrap(element);
  }
  if (images.some((image) => image.status === 'unsafe')) warnings.push('Some images had unsupported addresses and were left out.');
}

// ---- whitespace and tidying ------------------------------------------------------------

function normalizeWhitespace(root: Element): void {
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (node.parentElement?.closest('pre')) continue;
    node.data = node.data.replace(/[\u00a0\u200b\ufeff]/g, (char) => (char === '\u00a0' ? ' ' : '')).replace(/[\s]+/g, ' ');
  }

  // Trim the edges of every block, and drop whitespace between blocks.
  const blocks = [root, ...Array.from(root.querySelectorAll('*')).filter((element) => BLOCK_TAGS.has(tagOf(element)) && tagOf(element) !== 'pre')];
  for (const block of blocks) {
    for (const child of Array.from(block.childNodes)) {
      if (child.nodeType === 3 && !(child.textContent ?? '').trim()) {
        const before = child.previousSibling;
        const after = child.nextSibling;
        const betweenBlocks = (!before || (isElement(before) && BLOCK_TAGS.has(tagOf(before)))) || (!after || (isElement(after) && BLOCK_TAGS.has(tagOf(after))));
        if (betweenBlocks) child.remove();
      }
    }
    trimEdge(block, 'start');
    trimEdge(block, 'end');
  }

  // <br> at the end of a block, or between blocks at the top level, is layout noise.
  for (const br of Array.from(root.querySelectorAll('br'))) {
    const parent = br.parentElement!;
    const atEnd = !br.nextSibling && parent !== root && BLOCK_TAGS.has(tagOf(parent));
    const isBlockOrEdge = (node: Node | null) => !node || (isElement(node) && BLOCK_TAGS.has(tagOf(node)));
    const betweenBlocks = parent === root && (isBlockOrEdge(br.previousSibling) || isBlockOrEdge(br.nextSibling)) && hasBlockChild(root);
    if (atEnd || betweenBlocks) br.remove();
  }
}

function hasBlockChild(element: Element): boolean {
  return Array.from(element.children).some((child) => BLOCK_TAGS.has(tagOf(child)));
}

function trimEdge(block: Element, edge: 'start' | 'end'): void {
  let node: Node | null = edge === 'start' ? block.firstChild : block.lastChild;
  while (node) {
    if (node.nodeType === 3) {
      const text = node as Text;
      text.data = edge === 'start' ? text.data.replace(/^\s+/, '') : text.data.replace(/\s+$/, '');
      if (text.data) return;
      const next: Node | null = edge === 'start' ? node.nextSibling : node.previousSibling;
      text.remove();
      node = next;
    } else if (isElement(node) && !BLOCK_TAGS.has(tagOf(node)) && !['br', 'img'].includes(tagOf(node))) {
      node = edge === 'start' ? node.firstChild : node.lastChild;
    } else {
      return;
    }
  }
}

function removeEmpty(root: Element): void {
  for (const element of Array.from(root.querySelectorAll('*')).reverse()) {
    const tag = tagOf(element);
    if (['br', 'img', 'hr', 'td', 'th', 'tr', 'thead', 'tbody', 'tfoot', 'table'].includes(tag)) continue;
    if (!hasVisibleContent(element) && !element.querySelector('br')) element.remove();
    else if (['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li'].includes(tag) && !hasVisibleContent(element)) element.remove();
  }
  for (const table of Array.from(root.querySelectorAll('table'))) {
    if (!hasVisibleContent(table)) table.remove();
  }
}

const MERGEABLE = new Set(['strong', 'em', 'u', 's', 'sub', 'sup', 'code', 'mark']);

function mergeAdjacent(root: Element): void {
  // Nested duplicates: <strong><strong>x</strong></strong>.
  for (const element of Array.from(root.querySelectorAll('strong strong, em em, u u, s s, code code, sup sup, sub sub'))) unwrap(element);
  // Neighbours: <strong>a</strong><strong>b</strong> -> <strong>ab</strong>.
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (!MERGEABLE.has(tagOf(element)) || !element.isConnected && !root.contains(element)) continue;
    let next = element.nextSibling;
    while (next && isElement(next) && tagOf(next) === tagOf(element) && !next.attributes.length && !element.attributes.length) {
      while (next.firstChild) element.appendChild(next.firstChild);
      const after: ChildNode | null = next.nextSibling;
      next.remove();
      next = after;
    }
  }
  root.normalize();
}

function tidyHeadings(root: Element): void {
  for (const heading of Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'))) {
    // Headings are bold already.
    const only = heading.children.length === 1 ? heading.children[0] : null;
    if (only && tagOf(only) === 'strong' && (only.textContent ?? '').trim() === (heading.textContent ?? '').trim()) unwrap(only);
    heading.querySelectorAll('h1, h2, h3, h4, h5, h6, p').forEach(unwrap);
  }
}

function wrapLooseInline(root: Element): void {
  const children = Array.from(root.childNodes);
  if (!children.some((child) => isElement(child) && BLOCK_TAGS.has(tagOf(child)))) return;
  let paragraph: Element | null = null;
  for (const child of children) {
    if (isElement(child) && BLOCK_TAGS.has(tagOf(child))) {
      paragraph = null;
      continue;
    }
    if (!paragraph) {
      if (child.nodeType === 3 && !(child.textContent ?? '').trim()) {
        child.remove();
        continue;
      }
      paragraph = root.ownerDocument.createElement('p');
      child.before(paragraph);
    }
    paragraph.appendChild(child);
  }
  root.querySelectorAll(':scope > p').forEach((p) => trimEdge(p, 'end'));
}

// ---- text output ---------------------------------------------------------------------

function codeText(root: Element): string {
  const container = root.querySelector('div') ?? root;
  const lines: string[] = [];
  container.childNodes.forEach((child) => {
    if (isElement(child) && tagOf(child) === 'br') lines.push('');
    else lines.push((child.textContent ?? '').replace(/\u00a0/g, ' '));
  });
  return lines.join('\n').replace(/\s+$/, '');
}

function blockText(element: Element, depth = 0): string {
  let out = '';
  element.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      out += child.textContent ?? '';
      return;
    }
    if (!isElement(child)) return;
    const tag = tagOf(child);
    if (tag === 'br') out += '\n';
    else if (tag === 'ul' || tag === 'ol') out += `${depth === 0 ? '\n' : ''}${blockText(child, depth + 1)}${depth === 0 ? '\n' : ''}`;
    else if (tag === 'li') {
      const list = child.parentElement;
      const marker = list && tagOf(list) === 'ol' ? `${Array.from(list.children).indexOf(child) + 1}.` : '-';
      const nested = Array.from(child.children).filter((grandchild) => ['ul', 'ol'].includes(tagOf(grandchild)));
      const own = Array.from(child.childNodes).filter((node) => !nested.includes(node as Element));
      const holder = child.ownerDocument.createElement('div');
      own.forEach((node) => holder.appendChild(node.cloneNode(true)));
      out += `${'  '.repeat(Math.max(0, depth - 1))}${marker} ${blockText(holder, depth).trim()}\n`;
      nested.forEach((list) => (out += blockText(list, depth + 1)));
    } else if (tag === 'table') out += `\n${blockText(child, depth)}\n`;
    else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') out += blockText(child, depth);
    else if (tag === 'tr') out += `${Array.from(child.children).map((cell) => blockText(cell, depth).trim().replace(/\n/g, ' ')).join('\t')}\n`;
    else if (BLOCK_TAGS.has(tag)) out += `\n${blockText(child, depth).trim()}\n\n`;
    else out += blockText(child, depth);
  });
  return out;
}
