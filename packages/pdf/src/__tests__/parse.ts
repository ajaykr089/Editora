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
  let text = latin1(data);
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
  // Objects packed into object streams; `text` gets them as they would stand in the file by themselves.
  for (const [id, dict] of Array.from(objects)) {
    if (!dict.startsWith('<</Type /ObjStm')) continue;
    const content = streams.get(id)!;
    const first = Number(/\/First (\d+)/.exec(dict)![1]);
    const index = content.slice(0, first).trim().split(' ').map(Number);
    for (let at = 0; at < index.length; at += 2) {
      const body = content.slice(first + index[at + 1], at + 3 < index.length ? first + index[at + 3] : undefined).trimEnd();
      objects.set(index[at], body);
      text += `\n${index[at]} 0 obj\n${body}\nendobj\n`;
    }
  }
  const ref = (value: string) => Number(/(\d+) 0 R/.exec(value)![1]);
  const decoders = fontDecoders(objects, streams);
  const pages = Array.from(objects.values())
    .filter((body) => /\/Type \/Page\b(?!s)/.test(body))
    .map((dict) => {
      const content = streams.get(ref(/\/Contents (\d+ 0 R)/.exec(dict)![1]))!;
      return { dict, content, text: showText(content, decoders) };
    });
  return { text, objects, streams, pages };
}

/** For each font resource name, how to turn shown bytes into text: WinAnsi, or the font's ToUnicode map. */
export type Decoders = Map<string, (hex: string) => string>;

/** The text shown by Tj operators, one line per BT/ET block. */
export function showText(content: string, decoders: Decoders = new Map()): string {
  return content
    .split('\nET')
    .map((block) =>
      Array.from(block.matchAll(/\/(F\d+) [\d.]+ Tf [^<]*<([0-9a-f]*)> Tj/g))
        .map(([, font, hex]) => (decoders.get(font) ?? winAnsiText)(hex))
        .join(''),
    )
    .filter(Boolean)
    .join('\n');
}

const winAnsiText = (hex: string) => hex.replace(/../g, (pair) => winAnsi(parseInt(pair, 16)));

function fontDecoders(objects: Map<number, string>, streams: Map<number, string>): Decoders {
  const decoders: Decoders = new Map();
  for (const body of objects.values()) {
    const fonts = /^<<\/Font <<(.*?)>>/.exec(body);
    if (!fonts) continue;
    for (const [, key, id] of fonts[1].matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const font = objects.get(Number(id))!;
      const toUnicode = /\/ToUnicode (\d+) 0 R/.exec(font);
      if (!toUnicode) continue;
      const map = new Map<string, string>();
      for (const [, code, text] of streams.get(Number(toUnicode[1]))!.matchAll(/<([0-9A-F]{2}|[0-9A-F]{4})> <([0-9A-F]{4,})>/g)) {
        map.set(code.toLowerCase(), String.fromCharCode(...text.match(/..../g)!.map((unit) => parseInt(unit, 16))));
      }
      decoders.set(key, (hex) => hex.replace([...map.keys()][0]?.length === 2 ? /../g : /..../g, (code) => map.get(code) ?? '\ufffd'));
    }
  }
  return decoders;
}
