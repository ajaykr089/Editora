const NAMES: Record<string, string> = {
  black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', navy: '000080', gray: '808080', grey: '808080', yellow: 'ffff00', orange: 'ffa500', purple: '800080', transparent: '00000000',
};

/** Red, green and blue from 0 to 255, and how solid it is from 0 to 1. `null` for a color it does not know. */
export function readColor(color: string): [number, number, number, number] | null {
  const text = color.trim().toLowerCase();
  let hex = NAMES[text] ?? /^#([0-9a-f]+)$/.exec(text)?.[1];
  if (hex) {
    if (hex.length === 3 || hex.length === 4) hex = hex.replace(/./g, '$&$&');
    if (hex.length !== 6 && hex.length !== 8) return null;
    const part = (at: number) => parseInt(hex!.slice(at, at + 2), 16);
    return [part(0), part(2), part(4), hex.length === 8 ? part(6) / 255 : 1];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(text);
  if (!rgb) return null;
  const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] ? 100 : 1);
  const parts = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])].map((value) => Math.min(255, Math.round(value)));
  return [parts[0], parts[1], parts[2], Math.min(1, alpha)];
}

export function needColor(color: string): [number, number, number, number] {
  const read = readColor(color);
  if (!read) throw new Error(`Unknown color "${color}". Use a hex color such as #1d4ed8, or rgb() or rgba().`);
  return read;
}
