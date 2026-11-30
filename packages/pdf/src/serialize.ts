/**
 * PDF object syntax (ISO 32000-1 section 7.3) and the file around it: header,
 * numbered objects, the cross-reference table and the trailer. Everything is
 * built as a "binary string" (one char per byte, codes 0-255) and turned into
 * bytes at the end, so stream data and text can be mixed freely.
 */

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
  for (let index = 0; index < bytes.length; index += 0x8000) out += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return out;
}

/** A binary string to bytes. */
export function toBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) out[index] = text.charCodeAt(index) & 0xff;
  return out;
}

/** Collects numbered objects and writes the file. */
export class PdfFile {
  private objects: Array<string | undefined> = [];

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
    this.objects[ref.id - 1] = `${serialize({ ...dict, Length: data.length })}\nstream\n${data}\nendstream`;
    return ref;
  }

  addStream(dict: PdfDict, data: string): Ref {
    return this.setStream(this.alloc(), dict, data);
  }

  /** The whole file. The ID is a hash of the content, so the same document always gives the same bytes. */
  build(root: Ref, info: Ref): Uint8Array {
    // The comment of high bytes marks the file as binary for tools that guess.
    let out = '%PDF-1.7\n%\xe2\xe3\xcf\xd3\n';
    const offsets: number[] = [];
    this.objects.forEach((body, index) => {
      if (body === undefined) throw new Error(`PDF object ${index + 1} was reserved but never written`);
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
