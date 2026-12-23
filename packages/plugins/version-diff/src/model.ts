import { parseHtmlInert } from '../../shared/sanitizeHtml';

/**
 * A document as a list of blocks made of words, which is what gets compared. Everything a reader could notice is kept:
 * the text, its formatting, links, pictures and their settings, headings, lists, tables and alignment. What has no name
 * here (a class, a data attribute) is kept as "attributes", so that no difference is passed over in silence.
 */

/** Named properties, such as `{ Bold: 'on', Link: 'https://…' }`. */
export type Props = Record<string, string>;

export interface Token {
  kind: 'word' | 'space' | 'break' | 'object' | 'cell';
  /** Tokens with the same key are the same word (or picture, or cell border) when two versions are lined up. */
  key: string;
  text: string;
  /** For words, the formatting; for pictures and cells, their settings. */
  props: Props;
  /** For pictures: what to show. */
  src?: string;
}

export interface Block {
  /** "Paragraph", "Heading 2", "Bulleted list item", "Table row"... */
  kind: string;
  props: Props;
  tokens: Token[];
}

const WORDS = /\s+|[\p{L}\p{N}\p{M}_]+(?:['\u2019][\p{L}\p{N}\p{M}_]+)*|[^\s\p{L}\p{N}\p{M}_]/gu;

const BLOCK_TAGS = new Set(
  'ADDRESS ARTICLE ASIDE BLOCKQUOTE CAPTION CENTER DD DETAILS DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN NAV OL P PRE SECTION SUMMARY TABLE TBODY TD TFOOT TH THEAD TR UL'.split(' '),
);
const OBJECTS: Record<string, string> = {
  IMG: 'Image', VIDEO: 'Video', AUDIO: 'Audio', IFRAME: 'Embedded page', OBJECT: 'Embedded object', EMBED: 'Embedded object',
  CANVAS: 'Drawing', INPUT: 'Field', SELECT: 'Field', TEXTAREA: 'Field', BUTTON: 'Button', SVG: 'Drawing', MATH: 'Formula', METER: 'Meter', PROGRESS: 'Progress bar',
};
const TAG_FORMAT: Record<string, [string, string]> = {
  B: ['Bold', 'on'], STRONG: ['Bold', 'on'], I: ['Italic', 'on'], EM: ['Italic', 'on'], U: ['Underline', 'on'], S: ['Strikethrough', 'on'],
  STRIKE: ['Strikethrough', 'on'], DEL: ['Strikethrough', 'on'], INS: ['Underline', 'on'], CODE: ['Code', 'on'], KBD: ['Keyboard key', 'on'],
  SUB: ['Subscript', 'on'], SUP: ['Superscript', 'on'], MARK: ['Highlight', 'on'], SMALL: ['Small text', 'on'], BIG: ['Large text', 'on'],
  Q: ['Quotation', 'on'], CITE: ['Citation', 'on'], ABBR: ['Abbreviation', 'on'], SAMP: ['Sample output', 'on'], VAR: ['Variable', 'on'],
};
/** CSS properties with a name people use. The rest are listed as "Style". */
const STYLE_NAMES: Record<string, string> = {
  color: 'Text color', 'background-color': 'Highlight', 'font-size': 'Font size', 'font-family': 'Font', 'line-height': 'Line height',
  'text-align': 'Alignment', direction: 'Direction', 'margin-left': 'Indent', 'padding-left': 'Indent', 'text-indent': 'First line indent',
  width: 'Width', height: 'Height', float: 'Float', 'list-style-type': 'List style', 'letter-spacing': 'Letter spacing', 'text-transform': 'Capitals',
};
const ATTRIBUTE_NAMES: Record<string, string> = {
  href: 'Link', target: 'Link opens in', title: 'Title', alt: 'Alternative text', width: 'Width', height: 'Height', align: 'Alignment', dir: 'Direction',
  lang: 'Language', colspan: 'Column span', rowspan: 'Row span', start: 'First number', value: 'Value', checked: 'Checked', 'data-checked': 'Checked', open: 'Open',
  color: 'Text color', face: 'Font', size: 'Font size', bgcolor: 'Highlight', 'data-track-change': 'Tracked change',
};
/** Editing state and other plugins' bookkeeping (the table plugin wraps a table once somebody clicks in it): not part of what the document says. */
const IGNORED_ATTRIBUTE =
  /^(?:style|src|contenteditable|spellcheck|draggable|tabindex|on\w+|data-translation-segment-id|data-comment(?:-.*)?|data-track-(?:author|time)|data-rte-.*)$/;
const IGNORED_CLASS = /^(?:rte-table-wrapper|rte-comment.*|rte-track-.*|rte-selected.*|selected|active)$/;

const isBlock = (node: Node): node is HTMLElement => node instanceof Element && BLOCK_TAGS.has(node.tagName);
const hasBlocks = (element: Element): boolean => Array.from(element.children).some((child) => isBlock(child) || hasBlocks(child));

/** The named differences an element makes: from its tag, its styles and its attributes. */
function propsOf(element: Element, inherited: Props = {}): Props {
  const props: Props = { ...inherited };
  const format = TAG_FORMAT[element.tagName];
  if (format) props[format[0]] = format[1];

  const other: string[] = [];
  for (const { name, value } of Array.from(element.attributes)) {
    if (IGNORED_ATTRIBUTE.test(name)) continue;
    if (name === 'class') {
      const classes = value.split(/\s+/).filter((item) => item && !IGNORED_CLASS.test(item)).sort();
      if (classes.length) other.push(`class ${classes.join(' ')}`);
    } else if (ATTRIBUTE_NAMES[name]) {
      props[ATTRIBUTE_NAMES[name]] = value.trim() || 'on';
    } else {
      other.push(value ? `${name} ${value}` : name);
    }
  }
  if (other.length) props.Attributes = [inherited.Attributes, ...other.sort()].filter(Boolean).join(', ');

  const style = (element as HTMLElement).style;
  const unnamed: string[] = [];
  for (const name of style ? Array.from(style) : []) {
    const value = style.getPropertyValue(name).trim();
    if (name === 'font-weight') {
      if (/^(?:bold|bolder|[6-9]00)$/.test(value)) props.Bold = 'on';
      else delete props.Bold;
    } else if (name === 'font-style') {
      if (value === 'normal') delete props.Italic;
      else props.Italic = 'on';
    } else if (name === 'text-decoration' || name === 'text-decoration-line') {
      if (value.includes('underline')) props.Underline = 'on';
      if (value.includes('line-through')) props.Strikethrough = 'on';
    } else if (name.startsWith('text-decoration-')) {
      if (!/^(?:initial|solid|auto|currentcolor)$/i.test(value)) unnamed.push(`${name}: ${value}`);
    } else if (name === 'vertical-align' && (value === 'sub' || value === 'super')) {
      props[value === 'sub' ? 'Subscript' : 'Superscript'] = 'on';
    } else if (STYLE_NAMES[name]) {
      props[STYLE_NAMES[name]] = value;
    } else {
      unnamed.push(`${name}: ${value}`);
    }
  }
  if (unnamed.length) props.Style = [inherited.Style, ...unnamed.sort()].filter(Boolean).join('; ');
  // Left is where text goes by itself.
  if (props.Alignment === 'left' || props.Alignment === 'start') delete props.Alignment;
  if (/^0(?:px|em|rem|%)?$/.test(props.Indent ?? '')) delete props.Indent;
  return props;
}

function objectToken(element: Element): Token {
  const tag = element.tagName.toUpperCase();
  const label = tag === 'INPUT' && element.getAttribute('type') === 'checkbox' ? 'Checkbox' : OBJECTS[tag] ?? 'Object';
  const src = element.getAttribute('src') ?? element.getAttribute('data') ?? element.querySelector('source')?.getAttribute('src') ?? '';
  const inner = /^(?:SVG|MATH|OBJECT|SELECT|TEXTAREA|BUTTON)$/.test(tag) ? element.innerHTML : '';
  return { kind: 'object', key: `${label}\n${src}\n${inner}`, text: label, props: propsOf(element), src };
}

function inlineTokens(nodes: Iterable<Node>, props: Props, preserve: boolean, out: Token[]): void {
  for (const child of Array.from(nodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      for (const text of (child.nodeValue ?? '').match(WORDS) ?? []) {
        const space = /^\s/.test(text);
        if (space && !preserve) {
          if (out[out.length - 1]?.kind !== 'space') out.push({ kind: 'space', key: ' ', text: ' ', props });
        } else {
          out.push({ kind: space ? 'space' : 'word', key: text, text, props });
        }
      }
    } else if (child instanceof Element) {
      const tag = child.tagName.toUpperCase();
      if (tag === 'BR') out.push({ kind: 'break', key: '\n', text: '\n', props: {} });
      else if (tag === 'WBR' || tag === 'SCRIPT' || tag === 'STYLE') continue;
      else if (OBJECTS[tag]) out.push(objectToken(child));
      else {
        // Paragraphs inside a table cell or a caption: a line each.
        const block = isBlock(child);
        if (block && out.length > 0 && !['break', 'cell'].includes(out[out.length - 1].kind)) out.push({ kind: 'break', key: '\n', text: '\n', props: {} });
        inlineTokens(child.childNodes, propsOf(child, props), preserve || tag === 'PRE', out);
      }
    }
  }
}

/** Spaces and line breaks at the ends of a block do not show. */
function trim(tokens: Token[], preserve: boolean): Token[] {
  const blank = (token: Token | undefined) => token !== undefined && (token.kind === 'break' || (token.kind === 'space' && !preserve));
  let start = 0;
  let end = tokens.length;
  while (start < end && tokens[start].kind === 'space' && !preserve) start += 1;
  while (end > start && blank(tokens[end - 1])) end -= 1;
  return tokens.slice(start, end);
}

const KINDS: Record<string, string> = {
  PRE: 'Code block', FIGCAPTION: 'Caption', CAPTION: 'Table caption', DT: 'Term', DD: 'Definition', SUMMARY: 'Summary',
};

export interface ReadOptions {
  /** Treat runs of spaces as one, and leave out empty paragraphs. */
  ignoreWhitespace: boolean;
}

export function readBlocks(html: string, { ignoreWhitespace }: ReadOptions): Block[] {
  const blocks: Block[] = [];

  const push = (kind: string, props: Props, tokens: Token[], preserve = !ignoreWhitespace) => {
    const trimmed = trim(tokens, preserve);
    if (trimmed.length === 0 && ignoreWhitespace) return;
    blocks.push({ kind, props, tokens: trimmed });
  };

  const within = (props: Props, label: string): Props => ({ ...props, Inside: props.Inside ? `${props.Inside} \u203a ${label}` : label });

  /** Walks the children of a container; loose text and inline elements between blocks make a paragraph of their own. */
  const walk = (parent: Element, context: Props, kind = 'Paragraph', own: Props = {}) => {
    let loose: Token[] = [];
    let first = true;
    const flush = () => {
      if (trim(loose, false).length > 0) {
        push(first ? kind : 'Paragraph', { ...context, ...(first ? own : {}) }, loose);
        first = false;
      }
      loose = [];
    };
    for (const child of Array.from(parent.childNodes)) {
      if (child instanceof Element && (isBlock(child) || hasBlocks(child))) {
        flush();
        // The first paragraph of a list item is the item.
        const isFirstLine = first && kind !== 'Paragraph' && /^(?:P|DIV)$/.test(child.tagName) && !hasBlocks(child);
        block(child, isFirstLine ? { ...context, ...own } : context, isFirstLine ? kind : undefined);
        if (isFirstLine) first = false;
      } else {
        inlineTokens([child], {}, !ignoreWhitespace, loose);
      }
    }
    flush();
    if (first && kind !== 'Paragraph') push(kind, { ...context, ...own }, []);
  };

  const table = (element: Element, context: Props) => {
    const settings = propsOf(element);
    const widths = Array.from(element.querySelectorAll(':scope > colgroup > col')).map((col) => (col as HTMLElement).style.width || col.getAttribute('width') || 'auto');
    if (widths.some((width) => width !== 'auto')) settings['Column widths'] = widths.join(', ');
    const rows = Array.from(element.querySelectorAll('tr')).filter((row) => row.closest('table') === element);
    element.querySelectorAll(':scope > caption').forEach((caption) => block(caption, context));
    rows.forEach((row, index) => {
      const tokens: Token[] = [];
      Array.from(row.children).forEach((cell) => {
        const { Bold: _bold, ...props } = propsOf(cell);
        if (cell.tagName === 'TH') props['Header cell'] = 'on';
        tokens.push({ kind: 'cell', key: 'cell', text: '', props });
        const content: Token[] = [];
        inlineTokens(cell.childNodes, {}, !ignoreWhitespace, content);
        tokens.push(...trim(content, !ignoreWhitespace));
      });
      const props: Props = { ...context, ...propsOf(row) };
      if (row.parentElement?.tagName === 'THEAD') props['Header row'] = 'on';
      if (index === 0) for (const [name, value] of Object.entries(settings)) props[`Table: ${name.toLowerCase()}`] = value;
      blocks.push({ kind: 'Table row', props, tokens });
    });
  };

  const list = (element: Element, context: Props, level: number) => {
    const { Inside: _inside, ...settings } = propsOf(element);
    Array.from(element.children).forEach((item, index) => {
      if (item.tagName === 'UL' || item.tagName === 'OL') return list(item, context, level + 1);
      const checkbox = item.querySelector(':scope > input[type="checkbox"], :scope > label > input[type="checkbox"]');
      const checklist = checkbox || item.hasAttribute('data-checked') || /check|task|todo/i.test(`${element.className} ${element.getAttribute('data-type') ?? ''}`);
      const kind = checklist ? 'Checklist item' : element.tagName === 'OL' ? 'Numbered list item' : 'Bulleted list item';
      const own: Props = { ...propsOf(item) };
      if (level > 1) own['List level'] = String(level);
      if (index === 0) for (const [name, value] of Object.entries(settings)) own[name === 'Attributes' ? 'List attributes' : name] = value;
      const nested = Array.from(item.children).filter((child) => child.tagName === 'UL' || child.tagName === 'OL');
      const line = item.cloneNode(true) as Element;
      Array.from(line.children).forEach((child) => (child.tagName === 'UL' || child.tagName === 'OL') && child.remove());
      walk(line, context, kind, own);
      nested.forEach((child) => list(child, context, level + 1));
    });
  };

  const block = (element: Element, context: Props, kind?: string) => {
    const tag = element.tagName;
    if (tag === 'HR') blocks.push({ kind: 'Horizontal line', props: { ...context, ...propsOf(element) }, tokens: [{ kind: 'object', key: 'hr', text: 'Horizontal line', props: {} }] });
    else if (tag === 'TABLE') table(element, context);
    else if (tag === 'UL' || tag === 'OL') list(element, context, 1);
    else if (tag === 'BLOCKQUOTE') walk(element, within({ ...context, ...propsOf(element) }, 'quotation'));
    else if (hasBlocks(element)) {
      const props = propsOf(element);
      const label = tag === 'DIV' ? (Object.keys(props).length === 0 ? '' : 'box') : tag === 'DETAILS' ? 'collapsible section' : tag.toLowerCase();
      walk(element, label ? within({ ...context, ...props }, label) : context);
    } else {
      const heading = /^H([1-6])$/.exec(tag);
      const tokens: Token[] = [];
      inlineTokens(element.childNodes, {}, !ignoreWhitespace || tag === 'PRE', tokens);
      const name = kind ?? (heading ? `Heading ${heading[1]}` : KINDS[tag] ?? 'Paragraph');
      push(name, { ...context, ...propsOf(element) }, tokens, !ignoreWhitespace || tag === 'PRE');
    }
  };

  walk(parseHtmlInert(html), {});
  return blocks;
}
