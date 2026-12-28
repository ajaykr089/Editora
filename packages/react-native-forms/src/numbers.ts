/** The sign between whole and part in this language: `.` or `,`. */
export function pointOf(locale?: string): string {
  try {
    return new Intl.NumberFormat(locale).format(1.5).replace(/[^.,٫]/g, '') || '.';
  } catch {
    return '.';
  }
}

const DIGITS = /[٠-٩۰-۹]/g;

/** Reads what people type. `null` if it is not a number, `undefined` if there is nothing. */
export function readNumber(typed: string, point: string): number | null | undefined {
  let text = typed.trim().replace(DIGITS, (digit) => String(digit.charCodeAt(0) & 15)).replace(/[\s\u00a0\u202f'’]/g, '').replace(/^\u2212/, '-');
  if (!text) return undefined;
  if (point === '٫') text = text.replace(/٬/g, '').replace(/٫/g, '.');
  else {
    const other = point === ',' ? '.' : ',';
    const groups = new RegExp(`^[-+]?\\d{1,3}(\\${other}\\d{3})+(\\${point}\\d*)?$`);
    // "1,234" is a thousand in English. "1,5" there can only be meant as one and a half.
    if (groups.test(text)) text = text.split(other).join('');
    text = text.replace(other, '.').replace(point, '.');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export const writeNumber = (value: unknown, point: string) => {
  if (typeof value !== 'number') return '';
  const text = String(value);
  // 1e21 and the like stay as they are, as no other writing keeps every digit.
  return text.includes('e') ? text : text.replace('.', point === '٫' ? '.' : point);
};
