/** What Windows-1252 has where Latin-1 has control characters. */
const WINDOWS = '\u20ac\ufffd\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\ufffd\u017d\ufffd\ufffd\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\ufffd\u017e\u0178';

/** UTF-8, or `null` when it is something else. Not every JavaScript engine for React Native has a TextDecoder. */
function fromUtf8(bytes: Uint8Array): string | null {
  const parts: string[] = [];
  let units: number[] = [];
  let isWide = false;
  for (let at = 0; at < bytes.length; ) {
    const first = bytes[at];
    const more = first < 0x80 ? 0 : first >= 0xc2 && first < 0xe0 ? 1 : first >= 0xe0 && first < 0xf0 ? 2 : first >= 0xf0 && first < 0xf5 ? 3 : -1;
    if (more < 0) return null;
    if (at + more >= bytes.length && more) {
      // A text that was cut off in the middle of a letter is still UTF-8. One letter at the end that would start a
      // wide one is more likely from an older program, unless there were wide ones before it.
      const isCut = (isWide || at + 1 < bytes.length) && bytes.subarray(at + 1).every((byte) => (byte & 0xc0) === 0x80);
      if (!isCut) return null;
      break;
    }
    isWide = isWide || more > 0;
    let code = more === 0 ? first : first & (0x3f >> more);
    for (let next = 1; next <= more; next += 1) {
      const byte = bytes[at + next];
      if ((byte & 0xc0) !== 0x80) return null;
      code = (code << 6) | (byte & 0x3f);
    }
    if (code > 0xffff) units.push(0xd800 + ((code - 0x10000) >> 10), 0xdc00 + ((code - 0x10000) & 0x3ff));
    else units.push(code);
    at += more + 1;
    if (units.length > 4000) {
      parts.push(String.fromCharCode(...units));
      units = [];
    }
  }
  return parts.join('') + String.fromCharCode(...units);
}

export const tidyText = (text: string) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
/** The text of a file, in UTF-8, UTF-16 or what older Windows programs write, with one kind of line end. */
export function decodeText(bytes: Uint8Array): string {
  const isLittle = bytes[0] === 0xff && bytes[1] === 0xfe;
  const parts: string[] = [];
  if (isLittle || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    for (let at = 2; at + 1 < bytes.length; at += 2) parts.push(String.fromCharCode(isLittle ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]));
  } else {
    const text = fromUtf8(bytes);
    if (text !== null) parts.push(text);
    else for (let from = 0; from < bytes.length; from += 4000) parts.push(Array.from(bytes.subarray(from, from + 4000), (byte) => (byte >= 0x80 && byte < 0xa0 ? WINDOWS[byte - 0x80] : String.fromCharCode(byte))).join(''));
  }
  return tidyText(parts.join(''));
}

/** The rows of a table saved as text. The separator is the one that splits the first rows most evenly. */
export function parseTable(text: string, name?: string): string[][] {
  const separators = /\.(tsv|tab)$/i.test(name ?? '') ? ['\t'] : [',', ';', '\t', '|'];
  const sample = text.slice(0, 20000);
  let best = { score: -1, separator: separators[0] };
  for (const separator of separators) {
    const rows = split(sample, separator).slice(0, 20);
    const wide = rows[0]?.length ?? 0;
    const score = wide < 2 ? 0 : wide * rows.filter((row) => row.length === wide).length ** 2;
    if (score > best.score) best = { score, separator };
  }
  return split(text, best.separator);
}
function split(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let isQuoted = false;
  const endCell = () => { row.push(cell); cell = ''; };
  const endRow = () => {
    endCell();
    // An empty line is not a row.
    if (row.length > 1 || row[0]) rows.push(row);
    row = [];
  };
  for (let at = 0; at < text.length; ) {
    const char = text[at];
    if (isQuoted) {
      const end = text.indexOf('"', at);
      if (end < 0) { cell += text.slice(at); break; }
      cell += text.slice(at, end);
      if (text[end + 1] === '"') { cell += '"'; at = end + 2; } else { isQuoted = false; at = end + 1; }
      continue;
    }
    // A quote in the middle of a cell, as in 5" pipe, is only a quote.
    if (char === '"' && !cell) isQuoted = true;
    else if (char === separator) endCell();
    else if (char === '\n') endRow();
    else cell += char;
    at += 1;
  }
  if (cell || row.length) endRow();
  return rows;
}
