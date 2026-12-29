// What the Word and PDF code expects from its platform and Hermes, React Native's engine, does not have. The build puts
// these in place of the names in the bundled code, so nothing global is added to or changed in the app.
import { Deflate, Inflate, Unzlib, Zlib } from 'fflate';
import { pauseIfLong } from './pause';

const native = globalThis as unknown as { URL?: { createObjectURL?: (blob: unknown) => string; revokeObjectURL?: (url: string) => void } };

// ---- compression --------------------------------------------------------------------------

/** Bytes given to the decompressor at a time. Small, so that a "zip bomb" is stopped before it has filled the memory. */
const STEP = 16 * 1024;

type Packer = { ondata: (chunk: Uint8Array, final: boolean) => void; push(chunk: Uint8Array, final?: boolean): void };

/** The small part of the streams API the callers use: one write, one close, and reads until it is done. */
class OneShot {
  readonly writable: { getWriter(): { write(bytes: Uint8Array): Promise<void>; close(): Promise<void> } };
  readonly readable: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(): Promise<void> } };

  constructor(packer: Packer, step: number) {
    const ready: Uint8Array[] = [];
    let input: Uint8Array | undefined;
    let at = 0;
    let finished = false;
    packer.ondata = (chunk) => {
      if (chunk.length) ready.push(chunk);
    };
    this.writable = {
      getWriter: () => ({
        write: async (bytes) => {
          input = bytes;
        },
        close: async () => undefined,
      }),
    };
    this.readable = {
      getReader: () => ({
        read: async () => {
          if (!ready.length && !finished) await pauseIfLong();
          while (!ready.length && !finished) {
            const bytes = input!;
            const end = Math.min(bytes.length, at + step);
            finished = end === bytes.length;
            packer.push(bytes.subarray(at, end), finished);
            at = end;
          }
          const value = ready.shift();
          return value ? { done: false, value } : { done: true };
        },
        cancel: async () => {
          finished = true;
          ready.length = 0;
        },
      }),
    };
  }
}

class CompressionStreamShim extends OneShot {
  constructor(format: string) {
    super((format === 'deflate' ? new Zlib({ level: 6 }) : new Deflate({ level: 6 })) as unknown as Packer, Infinity);
  }
}

class DecompressionStreamShim extends OneShot {
  constructor(format?: string) {
    // As browsers do for a format they lack: the PDF code then says what else a WOFF2 font can be given as.
    if (format === 'brotli') throw new TypeError(`Unsupported compression format: ${format}`);
    // PNG pictures and WOFF fonts have the zlib header (`deflate`), Word files do not (`deflate-raw`).
    super((format === 'deflate' ? new Unzlib() : new Inflate()) as unknown as Packer, STEP);
  }
}

// ---- text ---------------------------------------------------------------------------------

class TextEncoderShim {
  encode(text: string): Uint8Array {
    const out = new Uint8Array(text.length * 3);
    let length = 0;
    for (let index = 0; index < text.length; index += 1) {
      let code = text.charCodeAt(index);
      if (code >= 0xd800 && code <= 0xdfff) {
        const low = code < 0xdc00 ? text.charCodeAt(index + 1) : NaN;
        if (low >= 0xdc00 && low <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
          index += 1;
        } else code = 0xfffd; // Half of a pair.
      }
      if (code < 0x80) out[length++] = code;
      else {
        if (code < 0x800) out[length++] = 0xc0 | (code >> 6);
        else {
          if (code < 0x10000) out[length++] = 0xe0 | (code >> 12);
          else {
            out[length++] = 0xf0 | (code >> 18);
            out[length++] = 0x80 | ((code >> 12) & 63);
          }
          out[length++] = 0x80 | ((code >> 6) & 63);
        }
        out[length++] = 0x80 | (code & 63);
      }
    }
    return out.slice(0, length);
  }
}

/** UTF-8 only. Damaged bytes become "\ufffd", as they do in a browser. */
class TextDecoderShim {
  decode(bytes: Uint8Array): string {
    let out = '';
    let units: number[] = [];
    let at = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    while (at < bytes.length) {
      const first = bytes[at++];
      let code = first;
      if (first >= 0x80) {
        const more = first >= 0xc2 && first < 0xe0 ? 1 : first >= 0xe0 && first < 0xf0 ? 2 : first >= 0xf0 && first < 0xf5 ? 3 : 0;
        code = more ? first & (0x3f >> more) : 0xfffd;
        for (let index = 0; index < more; index += 1) {
          const next = bytes[at];
          // The second byte also rules out overlong forms, halves of pairs, and what is past the last character.
          const low = index ? 0x80 : first === 0xe0 ? 0xa0 : first === 0xf0 ? 0x90 : 0x80;
          const high = index ? 0xbf : first === 0xed ? 0x9f : first === 0xf4 ? 0x8f : 0xbf;
          if (next === undefined || next < low || next > high) {
            code = 0xfffd;
            break;
          }
          code = (code << 6) | (next & 63);
          at += 1;
        }
      }
      if (code > 0xffff) units.push(0xd800 + ((code - 0x10000) >> 10), 0xdc00 + ((code - 0x10000) & 0x3ff));
      else units.push(code);
      if (units.length > 4000) {
        out += String.fromCharCode.apply(null, units);
        units = [];
      }
    }
    return out + String.fromCharCode.apply(null, units);
  }
}

// ---- addresses ----------------------------------------------------------------------------

/**
 * Only what a link or picture address needs: `protocol`, `href`, and relative addresses resolved against a base. React
 * Native's own URL differs from version to version.
 */
class URLShim {
  static createObjectURL = native.URL?.createObjectURL?.bind(native.URL);
  static revokeObjectURL = native.URL?.revokeObjectURL?.bind(native.URL);
  readonly href: string;
  readonly protocol: string;

  constructor(address: string, base?: string) {
    const value = address.trim().replace(/[\t\n\r]/g, '');
    const full = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : base === undefined ? undefined : resolve(value, new URLShim(base).href);
    const scheme = /^([a-z][a-z\d+.-]*:)(.*)$/is.exec(full ?? '');
    if (!scheme) throw new TypeError(`Invalid URL: ${address}`);
    this.protocol = scheme[1].toLowerCase();
    let rest = scheme[2];
    if (/^(https?|ftp):$/.test(this.protocol)) {
      const parts = /^[/\\]*([^/\\?#]+)(.*)$/s.exec(rest);
      if (!parts || /[\s<>^|]/.test(parts[1])) throw new TypeError(`Invalid URL: ${address}`);
      rest = `//${parts[1].toLowerCase() === parts[1] || parts[1].includes('@') ? parts[1] : parts[1].toLowerCase()}${/^[/\\]/.test(parts[2]) ? '' : '/'}${parts[2]}`;
    }
    this.href = this.protocol + encode(rest);
  }
}

const encode = (value: string) =>
  value.replace(/[^\u0021-\u007e]+|["<>`]/g, (part) => encodeURIComponent(part.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd')));

function resolve(value: string, base: string): string | undefined {
  const parts = /^([^:]+:)(\/\/[^/?#]*)([^?#]*)(\?[^#]*)?/.exec(base);
  if (!parts) return undefined;
  const [, scheme, host, path, query = ''] = parts;
  if (value.startsWith('//')) return scheme + value;
  if (!value) return scheme + host + path + query;
  if (value[0] === '#') return scheme + host + path + query + value;
  if (value[0] === '?') return scheme + host + path + value;
  const [, own, tail] = /^([^?#]*)(.*)$/s.exec(value)!;
  const out: string[] = [];
  const names = (own[0] === '/' ? own : path.slice(0, path.lastIndexOf('/') + 1) + own).split('/').slice(1);
  names.forEach((name, index) => {
    const last = index === names.length - 1;
    if (name === '..') out.pop();
    else if (name !== '.') out.push(name);
    if (last && (name === '..' || name === '.')) out.push('');
  });
  return `${scheme}${host}/${out.join('/')}${tail}`;
}

export {
  CompressionStreamShim as CompressionStream,
  DecompressionStreamShim as DecompressionStream,
  TextDecoderShim as TextDecoder,
  TextEncoderShim as TextEncoder,
  URLShim as URL,
};
