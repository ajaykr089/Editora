import type { MarkedExtension, Token } from 'marked';
import { escapeHtml } from './highlight';

/**
 * Footnotes in the rich surface. The preview collects the notes at the end and numbers them (marked-footnote);
 * the rich surface is converted back to markdown, so here a reference stays a reference and a note stays where
 * it is written:
 *
 * - `text[^label]` is a small uneditable marker, deleted as one character;
 * - `[^label]: the note` is a block whose text is edited like any other.
 *
 * Which text counts as a footnote is what the preview decides: a reference needs a note with its label.
 */

// The same text marked-footnote takes for a note: the rest of the line, and the lines indented under it.
const DEFINITION = /^\[\^([^\]\n]+)\]:[ \t]*([^\n]*(?:\n+ {4}[^\n]*)*)(?:\n|$)/;
const REFERENCE = /^\[\^([^\]\n]+)\]/;

// The labels that have a note, for the document being read. References are read after every block has been.
const labelsOf = new WeakMap<object, Set<string>>();

/**
 * Attribute values that carry source text are URI-encoded: the sanitiser drops an attribute that looks as if
 * it could close a comment or a tag, and TeX or a label can.
 */
export const encodeSource = (source: string): string => encodeURIComponent(source.replace(/[\ud800-\udfff]/gu, '\ufffd'));

export const decodeSource = (value: string | null): string => {
  try {
    return decodeURIComponent(value ?? '');
  } catch {
    return '';
  }
};

/** The label in an attribute written here, or '' when it could not be a label (the HTML may have been pasted). */
export const labelFrom = (element: Element, attribute: string): string => {
  const label = decodeSource(element.getAttribute(attribute));
  return /^[^\]\n]+$/.test(label) ? label : '';
};

/** A reference at the start of a text, as written, when there is a note for it; otherwise ''. */
export const referenceAt = (text: string, labels: ReadonlySet<string>): string => {
  const match = REFERENCE.exec(text);
  return match && labels.has(match[1]) ? match[0] : '';
};

export const richFootnotes = (): MarkedExtension => ({
  // A `\$` or `\[` that is only that character is marked, so that it is still one when it is written back: a
  // formula or a reference can also be typed. (Any other text is left to the default renderer.)
  renderer: {
    text: (token) =>
      token.type === 'escape' && (token.text === '$' || token.text === '[')
        ? `<span data-md-literal="">${token.text}</span>`
        : false,
  },
  extensions: [
    {
      name: 'footnoteNote',
      level: 'block',
      tokenizer(src) {
        const match = DEFINITION.exec(src);
        if (!match) return undefined;
        const labels = labelsOf.get(this.lexer) ?? new Set<string>();
        labels.add(match[1]);
        labelsOf.set(this.lexer, labels);
        const content = match[2].replace(/\n {4}/g, '\n');
        return { type: 'footnoteNote', raw: match[0], label: match[1], tokens: this.lexer.blockTokens(content, []) };
      },
      renderer(token) {
        const label = token.label as string;
        const content = this.parser.parse(token.tokens as Token[]);
        return (
          `<div class="md-rich-note" data-md-note="${encodeSource(label)}" data-md-label="${escapeHtml(label)}">` +
          `${content.trim() || '<p><br></p>'}</div>\n`
        );
      },
    },
    {
      name: 'footnoteMark',
      level: 'inline',
      start(src) {
        const index = src.indexOf('[^');
        return index === -1 ? undefined : index;
      },
      tokenizer(src) {
        const match = REFERENCE.exec(src);
        if (!match || !labelsOf.get(this.lexer)?.has(match[1])) return undefined;
        return { type: 'footnoteMark', raw: match[0], label: match[1] };
      },
      renderer(token) {
        const label = token.label as string;
        return `<sup class="md-rich-ref" contenteditable="false" data-md-ref="${encodeSource(label)}">${escapeHtml(label)}</sup>`;
      },
    },
  ],
});
