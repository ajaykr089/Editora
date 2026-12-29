/**
 * An ICC profile for sRGB, made here from the numbers in the standard (IEC 61966-2-1): PDF/A asks for one in the file, so
 * colours look the same on any device in years to come.
 */

import { pow } from './steady.js';

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));
const u16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number) => [...u16(value >>> 16), ...u16(value)];
/** Numbers with sixteen bits after the point. */
const fixed = (value: number) => u32(Math.round(value * 65536));

/** The white of ICC profiles (D50), and the sRGB primaries adapted to it. */
const WHITE = [0.9642, 1, 0.8249];
const PRIMARIES = { rXYZ: [0.43607, 0.22249, 0.01392], gXYZ: [0.38515, 0.71687, 0.09708], bXYZ: [0.14307, 0.06061, 0.7141] };
const CURVE_POINTS = 1024;

/** How sRGB numbers become light. */
const light = (value: number) => (value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4));

export function srgbProfile(): string {
  const xyz = (values: number[]) => [...ascii('XYZ '), 0, 0, 0, 0, ...values.flatMap(fixed)];
  const text = 'sRGB IEC61966-2.1';
  const curve = [...ascii('curv'), 0, 0, 0, 0, ...u32(CURVE_POINTS), ...Array.from({ length: CURVE_POINTS }, (_, index) => u16(Math.round(light(index / (CURVE_POINTS - 1)) * 65535))).flat()];
  const tags: Array<[string[], number[]]> = [
    // The name in ASCII, with empty Unicode and Macintosh forms after it.
    [['desc'], [...ascii('desc'), 0, 0, 0, 0, ...u32(text.length + 1), ...ascii(text), 0, ...new Array<number>(78).fill(0)]],
    [['cprt'], [...ascii('text'), 0, 0, 0, 0, ...ascii('No copyright, use freely'), 0]],
    [['wtpt'], xyz(WHITE)],
    ...Object.entries(PRIMARIES).map(([tag, values]): [string[], number[]] => [[tag], xyz(values)]),
    // The three colours share one curve.
    [['rTRC', 'gTRC', 'bTRC'], curve],
  ];
  const count = tags.reduce((total, [names]) => total + names.length, 0);
  const table: number[] = [...u32(count)];
  const data: number[] = [];
  const start = 128 + 4 + count * 12;
  for (const [names, content] of tags) {
    for (const tag of names) table.push(...ascii(tag), ...u32(start + data.length), ...u32(content.length));
    data.push(...content);
    while (data.length % 4) data.push(0);
  }
  const header = [
    ...u32(start + data.length), 0, 0, 0, 0,
    // Version 2.1, for a display, from RGB to XYZ.
    ...u32(0x02100000), ...ascii('mntrRGB XYZ '),
    ...[2026, 1, 1, 0, 0, 0].flatMap(u16), ...ascii('acsp'),
    ...new Array<number>(28).fill(0),
    ...WHITE.flatMap(fixed),
    ...new Array<number>(48).fill(0),
  ];
  let out = '';
  for (const byte of [...header, ...table, ...data]) out += String.fromCharCode(byte);
  return out;
}
