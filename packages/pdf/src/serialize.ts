/**
 * PDF object syntax (ISO 32000-1 section 7.3) and the file around it: header,
 * numbered objects, the cross-reference table and the trailer. Everything is
 * built as a "binary string" (one char per byte, codes 0-255) and turned into
 * bytes at the end, so stream data and text can be mixed freely.
 */

import type { Deflate } from './compress.js';
import { md5 } from './md5.js';

/** A reference to an indirect object. */
export class Ref {
  constructor(readonly id: number) {}
}

/** A PDF name, written `/Name`. Plain JS strings are written as PDF strings. */
export class Name {
  constructor(readonly name: string) {}
}

/** Bytes written as a hex string `<...>`, for text already encoded for a font or for binary IDs. */
export class Hex {
  constructor(readonly bytes: string) {}
}

/** Content already in PDF syntax, written as is. */
export class Raw {
  constructor(readonly text: string) {}
}

export type PdfValue = number | boolean | null | string | Name | Ref | Hex | Raw | PdfValue[] | PdfDict;
export interface PdfDict {
  [key: string]: PdfValue | undefined;
}

export const name = (value: string) => new Name(value);

/** A number with at most 3 decimals, never in exponent form. */
export function num(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1000) / 1000;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  let text = rounded.toFixed(3);
  text = text.replace(/\.?0+$/, '');
  return text;
}

const NAME_REGULAR = /^[!-~]$/;
const NAME_DELIMITERS = '()<>[]{}/%#';

function nameText(value: string): string {
  let out = '/';
  for (const char of value) {
    const code = char.charCodeAt(0);
    out += NAME_REGULAR.test(char) && !NAME_DELIMITERS.includes(char) ? char : `#${code.toString(16).padStart(2, '0')}`;
  }
  return out;
}

/**
 * A text string for the document (titles, alt text, link descriptions):
 * PDFDocEncoding matches Latin-1 for printable ASCII, so ASCII text is written
 * as a literal string and anything else as UTF-16BE with a byte order mark.
 */
function textString(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return `(${value.replace(/[\\()]/g, (char) => `\\${char}`)})`;
  let hex = 'FEFF';
  for (let index = 0; index < value.length; index += 1) hex += value.charCodeAt(index).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

function hexText(bytes: string): string {
  let out = '<';
  for (let index = 0; index < bytes.length; index += 1) out += bytes.charCodeAt(index).toString(16).padStart(2, '0');
  return `${out}>`;
}

export function serialize(value: PdfValue): string {
  if (value === null) return 'null';
  if (typeof value === 'number') return num(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return textString(value);
  if (value instanceof Name) return nameText(value.name);
  if (value instanceof Ref) return `${value.id} 0 R`;
  if (value instanceof Hex) return hexText(value.bytes);
  if (value instanceof Raw) return value.text;
  if (Array.isArray(value)) return `[${value.map(serialize).join(' ')}]`;
  let out = '<<';
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined) continue;
    out += `${nameText(key)} ${serialize(entry)}`;
  }
  return `${out}>>`;
}

/** Bytes to a binary string. */
export function binary(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(index, index + 0x8000) as unknown as number[]);
  return out;
}

/** A binary string to bytes. */
export function toBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) out[index] = text.charCodeAt(index) & 0xff;
  return out;
}

/** The comment of high bytes marks the file as binary for tools that guess. */
const HEADER = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
const OBJECTS_PER_STREAM = 200;

/** Collects numbered objects and writes the file. */
export class PdfFile {
  private objects: Array<string | undefined> = [];
  /** Numbers of the stream objects, which cannot go into an object stream. */
  private streams = new Set<number>();

  /** Reserve an object number, to refer to an object before writing it. */
  alloc(): Ref {
    this.objects.push(undefined);
    return new Ref(this.objects.length);
  }

  set(ref: Ref, value: PdfValue): Ref {
    this.objects[ref.id - 1] = serialize(value);
    return ref;
  }

  add(value: PdfValue): Ref {
    return this.set(this.alloc(), value);
  }

  /** A stream object. `data` is a binary string, already compressed if `dict` says so. */
  setStream(ref: Ref, dict: PdfDict, data: string): Ref {
    this.streams.add(ref.id);
    this.objects[ref.id - 1] = `${serialize({ ...dict, Length: data.length })}\nstream\n${data}\nendstream`;
    return ref;
  }

  addStream(dict: PdfDict, data: string): Ref {
    return this.setStream(this.alloc(), dict, data);
  }

  /**
   * The whole file. The ID is a hash of the content, so the same objects always give the same bytes. With `deflate`, the
   * objects that are not streams (most of a tagged file: its structure tree) are packed into compressed object streams.
   */
  async build(root: Ref, info: Ref, deflate?: Deflate): Promise<Uint8Array> {
    this.objects.forEach((body, index) => {
      if (body === undefined) throw new Error(`PDF object ${index + 1} was reserved but never written`);
    });
    return (deflate && (await this.buildPacked(root, info, deflate))) ?? this.buildPlain(root, info);
  }

  /** Object streams and a cross-reference stream (PDF 1.5), or null where there is no compression. */
  private async buildPacked(root: Ref, info: Ref, deflate: Deflate): Promise<Uint8Array | null> {
    const bodies = this.objects as string[];
    const ids = bodies.map((_, index) => index + 1).filter((id) => !this.streams.has(id));
    /** Per object: [1, offset, 0], or [2, number of its object stream, place in it]. */
    const entries: Array<[number, number, number]> = [[0, 0, 0xffff]];
    const packs: string[] = [];
    let next = bodies.length;
    // A reader unpacks a whole object stream to get at one object, so they are kept to a moderate size.
    for (let start = 0; start < ids.length; start += OBJECTS_PER_STREAM) {
      const pack = ids.slice(start, start + OBJECTS_PER_STREAM);
      next += 1;
      let index = '';
      let content = '';
      pack.forEach((id, place) => {
        index += `${id} ${content.length} `;
        content += `${bodies[id - 1]}\n`;
        entries[id] = [2, next, place];
      });
      const data = await deflate(index + content);
      if (data === null) return null;
      packs.push(`${serialize({ Type: new Name('ObjStm'), N: pack.length, First: index.length, Filter: new Name('FlateDecode'), Length: data.length })}\nstream\n${data}\nendstream`);
    }

    const out: string[] = [HEADER];
    let length = HEADER.length;
    const write = (id: number, body: string) => {
      const text = `${id} 0 obj\n${body}\nendobj\n`;
      entries[id] = [1, length, 0];
      out.push(text);
      length += text.length;
    };
    bodies.forEach((body, index) => this.streams.has(index + 1) && write(index + 1, body));
    packs.forEach((body, index) => write(this.objects.length + index + 1, body));

    const xref = next + 1;
    const start = length;
    entries[xref] = [1, start, 0];
    let table = '';
    for (const [type, second, third] of entries) {
      table += String.fromCharCode(type, second >>> 24, (second >>> 16) & 255, (second >>> 8) & 255, second & 255, third >>> 8, third & 255);
    }
    const data = await deflate(table);
    if (data === null) return null;
    const id = new Hex(md5(out.join('') + table));
    const dict = { Type: new Name('XRef'), Size: xref + 1, W: [1, 4, 2], Root: root, Info: info, ID: [id, id], Filter: new Name('FlateDecode'), Length: data.length };
    out.push(`${xref} 0 obj\n${serialize(dict)}\nstream\n${data}\nendstream\nendobj\nstartxref\n${start}\n%%EOF\n`);
    return toBytes(out.join(''));
  }

  private buildPlain(root: Ref, info: Ref): Uint8Array {
    let out = HEADER;
    const offsets: number[] = [];
    (this.objects as string[]).forEach((body, index) => {
      offsets.push(out.length);
      out += `${index + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f\r\n`;
    for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n\r\n`;
    const id = new Hex(md5(out));
    out += `trailer\n${serialize({ Size: this.objects.length + 1, Root: root, Info: info, ID: [id, id] })}\nstartxref\n${xref}\n%%EOF\n`;
    return toBytes(out);
  }
}
