import type { PIIRedactionSeverity, PIIRedactionType } from './PIIRedactionPlugin.native';

export interface PIIRegexDescriptor {
  type: PIIRedactionType;
  label: string;
  severity: PIIRedactionSeverity;
  enabled: boolean;
  pattern: RegExp;
  validator?: (match: string) => boolean;
}

/** Where a match is: in the text people read, or in something the page carries along with it. */
export type PIILocation = 'text' | 'link' | 'description' | 'attribute';

export interface Detection {
  type: PIIRedactionType;
  severity: PIIRedactionSeverity;
  value: string;
  location: PIILocation;
  excerpt: string;
  /** Text: the nodes the match runs through, in order. */
  parts?: { node: Text; start: number; end: number }[];
  element?: Element;
  attribute?: string;
}

const BLOCKS =
  'p,div,li,td,th,h1,h2,h3,h4,h5,h6,pre,blockquote,section,article,figure,figcaption,dt,dd,summary,caption,address,header,footer,aside,main,ul,ol,table,tr';
const CODE = 'code, pre, kbd, samp';
/** Attributes that are written by the editor or say how something looks. */
const PLAIN_ATTRIBUTES = /^(class|style|contenteditable|spellcheck|tabindex|role|width|height|colspan|rowspan|target|rel|type|draggable|dir|lang)$/;
/** Names and numbers for machines: a long id is not a phone number. */
const NUMBERS: ReadonlySet<PIIRedactionType> = new Set<PIIRedactionType>(['phone', 'credit-card', 'ssn', 'ipv4']);

/** mod 97, as every IBAN is checked. */
export function isValidIban(value: string): boolean {
  const compact = value.replace(/\s/g, '').toUpperCase();
  if (compact.length < 15 || compact.length > 34) return false;
  let rest = 0;
  for (const char of compact.slice(4) + compact.slice(0, 4)) {
    for (const digit of String(parseInt(char, 36))) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

function matchesIn(text: string, detectors: PIIRegexDescriptor[]): { detector: PIIRegexDescriptor; value: string; start: number }[] {
  const found: { detector: PIIRegexDescriptor; value: string; start: number }[] = [];
  detectors.forEach((detector) => {
    if (!detector.enabled) return;
    for (const match of text.matchAll(new RegExp(detector.pattern.source, detector.pattern.flags))) {
      if (match[0] && (!detector.validator || detector.validator(match[0]))) found.push({ detector, value: match[0], start: match.index ?? 0 });
    }
  });
  found.sort((a, b) => a.start - b.start || b.value.length - a.value.length);
  let end = -1;
  return found.filter((item) => {
    if (item.start < end) return false;
    end = item.start + item.value.length;
    return true;
  });
}

const excerptOf = (text: string, start: number, length: number): string =>
  text.slice(Math.max(0, start - 28), start + length + 28).replace(/\s+/g, ' ').trim();

const decoded = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

function locationOf(attribute: string): PIILocation {
  if (/^(href|src|srcset|poster|cite|action|xlink:href)$/.test(attribute)) return 'link';
  if (/^(alt|title|aria-label|placeholder)$/.test(attribute)) return 'description';
  return 'attribute';
}

/**
 * Everything in the document that matches a detector, in reading order. Text is read a block at a time, so an
 * address with one bold letter is still an address; links, descriptions and other attributes are read too, as
 * they leave with the document although nobody sees them.
 */
export function detectPII(editor: HTMLElement, detectors: PIIRegexDescriptor[], options: { skipCode: boolean }): Detection[] {
  const found: Detection[] = [];
  let nodes: Text[] = [];

  const flush = () => {
    const text = nodes.map((node) => node.data).join('');
    matchesIn(text, detectors).forEach(({ detector, value, start }) => {
      const parts: NonNullable<Detection['parts']> = [];
      let offset = 0;
      nodes.forEach((node) => {
        const from = Math.max(start, offset);
        const to = Math.min(start + value.length, offset + node.data.length);
        if (from < to) parts.push({ node, start: from - offset, end: to - offset });
        offset += node.data.length;
      });
      found.push({ type: detector.type, severity: detector.severity, value, location: 'text', excerpt: excerptOf(text, start, value.length), parts });
    });
    nodes = [];
  };

  const readAttributes = (element: Element) => {
    Array.from(element.attributes).forEach(({ name, value }) => {
      if (!value || PLAIN_ATTRIBUTES.test(name) || /^data:/i.test(value)) return;
      const location = locationOf(name);
      const text = location === 'link' ? decoded(value) : value;
      const forPeople = location === 'description' || /^\s*(tel|sms|callto|whatsapp):/i.test(value);
      matchesIn(text, forPeople ? detectors : detectors.filter((detector) => !NUMBERS.has(detector.type))).forEach(({ detector, value: match, start }) => {
        found.push({ type: detector.type, severity: detector.severity, value: match, location, excerpt: excerptOf(text, start, match.length), element, attribute: name });
      });
    });
  };

  const read = (parent: Node) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        nodes.push(child as Text);
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const element = child as Element;
      if (options.skipCode && element.matches(CODE)) {
        flush();
        return;
      }
      const block = element.tagName === 'BR' || element.matches(BLOCKS);
      if (block) flush();
      readAttributes(element);
      read(element);
      if (block) flush();
    });
  };
  read(editor);
  flush();
  return found;
}

/** Take what was detected out of the document. A link or image address is dropped whole: half of one is no use. */
export function redactDetections(detections: Detection[], replacementFor: (detection: Detection) => string): void {
  // From the end, so that the places found earlier in a text node stay right.
  [...detections].reverse().forEach((detection) => {
    const { parts, element, attribute } = detection;
    if (parts) {
      parts.forEach(({ node, start, end }, index) => {
        node.replaceData(start, end - start, index === 0 ? replacementFor(detection) : '');
        const parent = node.parentElement;
        if (!node.data && parent?.matches('b, strong, i, em, u, s, span, mark, sub, sup') && !parent.textContent && !parent.children.length) parent.remove();
      });
      return;
    }
    if (!element || !attribute || !element.hasAttribute(attribute)) return;
    if (detection.location !== 'link') {
      element.setAttribute(attribute, (element.getAttribute(attribute) ?? '').split(detection.value).join(replacementFor(detection)));
      return;
    }
    element.removeAttribute(attribute);
    if (element.tagName === 'A' && !element.id && !element.getAttribute('name')) element.replaceWith(...Array.from(element.childNodes));
  });
}
