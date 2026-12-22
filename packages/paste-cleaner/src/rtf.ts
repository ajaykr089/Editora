// Word puts the pictures of a copy on the clipboard twice: in the HTML as `file:///.../clip_image001.png`, a path a
// web page cannot read, and in the RTF as hex data. This reads the RTF pictures so the HTML's images can use them.

export interface RtfPicture {
  type: 'image/png' | 'image/jpeg';
  hex: string;
}

/** The end of the group that opens at `open` (a `{`), skipping escaped braces. */
function groupEnd(rtf: string, open: number): number {
  let depth = 0;
  for (let index = open; index < rtf.length; index += 1) {
    const char = rtf[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return rtf.length - 1;
}

/** The text of a group with the groups inside it left out. */
function ownText(group: string): string {
  let result = '';
  let depth = 0;
  for (let index = 0; index < group.length; index += 1) {
    const char = group[index];
    if (char === '\\' && depth <= 1) {
      result += char + (group[index + 1] ?? '');
      index += 1;
      continue;
    }
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      // A group left out still ends the control word before it (`\bliptag-25{\*\blipuid ...}8950...`).
      if (depth === 1) result += ' ';
    } else if (depth === 1) result += char;
  }
  return result;
}

/** The PNG and JPEG pictures in `rtf`, in document order. */
export function extractRtfPictures(rtf: string): RtfPicture[] {
  const pictures: RtfPicture[] = [];
  const skipUntil: number[] = [];
  const pattern = /\{\\(\*\\)?(nonshppict|pict)\b/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(rtf))) {
    const open = match.index;
    const end = groupEnd(rtf, open);
    if (skipUntil.length && open < skipUntil[skipUntil.length - 1]) continue;
    if (match[2] === 'nonshppict') {
      skipUntil.push(end);
      pattern.lastIndex = end;
      continue;
    }
    const body = ownText(rtf.slice(open, end + 1));
    const type = /\\pngblip\b/.test(body) ? 'image/png' : /\\jpegblip\b/.test(body) ? 'image/jpeg' : null;
    const hex = body.replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[^0-9a-f]/gi, '');
    // Only pictures a browser can show count: the others (WMF, EMF) are Word's stand-ins for older readers, kept
    // beside the real picture for a floating or rotated image.
    if (type) pictures.push({ type, hex });
    pattern.lastIndex = end;
  }
  return pictures;
}

/** A data: URL for a picture, or null. */
export function pictureDataUrl(picture: RtfPicture): string | null {
  if (picture.hex.length < 16 || picture.hex.length % 2 !== 0) return null;
  let binary = '';
  for (let index = 0; index < picture.hex.length; index += 2) {
    binary += String.fromCharCode(parseInt(picture.hex.slice(index, index + 2), 16));
  }
  const base64 = typeof btoa === 'function'
    ? btoa(binary)
    : (globalThis as { Buffer?: { from(value: string, encoding: string): { toString(encoding: string): string } } }).Buffer
      ?.from(binary, 'binary').toString('base64');
  return base64 ? `data:${picture.type};base64,${base64}` : null;
}
