/**
 * A small PDF reader for the tests: objects by number, decompressed content
 * streams, and the text each page shows (standard fonts, WinAnsiEncoding).
 */

import { inflateSync } from 'node:zlib';

export interface ParsedPdf {
  text: string;
  objects: Map<number, string>;
  streams: Map<number, string>;
  pages: Array<{ dict: string; content: string; text: string }>;
}

const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

const HIGH = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
const winAnsi = (code: number) => (code >= 0x80 && code <= 0x9f ? HIGH[code - 0x80] : String.fromCharCode(code));

export function parsePdf(data: Uint8Array): ParsedPdf {
  const text = latin1(data);
  const objects = new Map<number, string>();
  const streams = new Map<number, string>();
  for (const match of text.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)) {
    const id = Number(match[1]);
    const body = match[2];
    objects.set(id, body);
    const stream = /^([\s\S]*?)\nstream\n([\s\S]*)\nendstream$/.exec(body);
    if (stream) {
      const raw = stream[2];
      streams.set(id, stream[1].includes('/FlateDecode') ? inflateSync(Buffer.from(raw, 'latin1')).toString('latin1') : raw);
    }
  }
  const ref = (value: string) => Number(/(\d+) 0 R/.exec(value)![1]);
  const pages = Array.from(objects.values())
    .filter((body) => /\/Type \/Page\b(?!s)/.test(body))
    .map((dict) => {
      const content = streams.get(ref(/\/Contents (\d+ 0 R)/.exec(dict)![1]))!;
      return { dict, content, text: showText(content) };
    });
  return { text, objects, streams, pages };
}

/** The text shown by Tj operators, one line per BT/ET block. */
export function showText(content: string): string {
  return content
    .split('\nET')
    .map((block) =>
      Array.from(block.matchAll(/<([0-9a-f]*)> Tj/g))
        .map((match) => match[1].replace(/../g, (pair) => winAnsi(parseInt(pair, 16))))
        .join(''),
    )
    .filter(Boolean)
    .join('\n');
}
