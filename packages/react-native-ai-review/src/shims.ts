// What the code shared with the web package expects and Hermes, React Native's engine, may not have. The build puts these
// in place of the names in the bundled code, so nothing global is added to or changed in the app.

/** Reads UTF-8 that arrives in pieces. Text that was read already, which is what this package's own fetch gives, passes through. */
class TextDecoderShim {
  private code = 0;
  private left = 0;

  decode(input?: Uint8Array | string, options?: { stream?: boolean }): string {
    if (typeof input === 'string') return input;
    let out = '';
    for (const byte of input ?? []) {
      if (this.left && (byte & 0xc0) === 0x80) {
        this.code = (this.code << 6) | (byte & 0x3f);
        this.left -= 1;
        if (!this.left) out += this.code <= 0x10ffff ? String.fromCodePoint(this.code) : '\ufffd';
        continue;
      }
      if (this.left) out += '\ufffd';
      this.left = byte >= 0xf0 && byte < 0xf8 ? 3 : byte >= 0xe0 && byte < 0xf0 ? 2 : byte >= 0xc2 && byte < 0xe0 ? 1 : 0;
      if (this.left) this.code = byte & (0x3f >> this.left);
      else out += byte < 0x80 ? String.fromCharCode(byte) : '\ufffd';
    }
    if (this.left && !options?.stream) {
      out += '\ufffd';
      this.left = 0;
    }
    return out;
  }
}

export { TextDecoderShim as TextDecoder };
