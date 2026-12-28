/** A small XML reader for MathML and SVG: elements, attributes and text; everything else is passed over. */

export interface XmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
}
export type XmlNode = XmlElement | string;

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

const decode = (value: string) =>
  value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (match, name: string) => {
    if (name[0] !== '#') return NAMED[name] ?? match;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });

export const isElement = (node: XmlNode): node is XmlElement => typeof node !== 'string';

/** The outermost element, with namespace prefixes left off tag names; undefined when there is none. */
export function parseXml(source: string): XmlElement | undefined {
  const root: XmlElement = { tag: '', attrs: {}, children: [] };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>[]*(?:\[[\s\S]*?\]\s*)?>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|[^<]+/g;
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const [whole, cdata, closing, name, attributes, empty] = match;
    const top = stack[stack.length - 1];
    if (cdata !== undefined) top.children.push(cdata);
    else if (whole[0] !== '<') top.children.push(decode(whole));
    else if (name) {
      const tag = name.replace(/^.*:/, '');
      if (closing) {
        const open = stack.map((element) => element.tag).lastIndexOf(tag);
        if (open > 0) stack.length = open;
        continue;
      }
      const element: XmlElement = { tag, attrs: {}, children: [] };
      for (const [, key, double, single] of attributes.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) element.attrs[key] = decode(double ?? single);
      top.children.push(element);
      if (!empty) stack.push(element);
    }
  }
  return root.children.find(isElement);
}

export const textOf = (node: XmlNode): string => (isElement(node) ? node.children.map(textOf).join('') : node);
