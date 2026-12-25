// Dates are 'YYYY-MM-DD' and times 'HH:MM', like in the kit for the web. A birthday stays the same day in every time zone that way.
export interface Day {
  year: number;
  /** 1 to 12. */
  month: number;
  day: number;
}

const two = (number: number) => String(number).padStart(2, '0');
export const toISO = ({ year, month, day }: Day) => `${String(year).padStart(4, '0')}-${two(month)}-${two(day)}`;
export const toTime = (hour: number, minute: number) => `${two(hour)}:${two(minute)}`;

/** Noon: no time zone leaves out that hour when the clocks change. */
export const dateOf = ({ year, month, day }: Day, hour = 12, minute = 0) => {
  const date = new Date(2000, month - 1, day, hour, minute);
  date.setFullYear(year, month - 1, day);
  return date;
};

export const daysIn = (year: number, month: number) => dateOf({ year, month: month + 1, day: 0 }).getDate();

export function parseDay(value: string | null | undefined): Day | null {
  const parts = /^(\d{4})-(\d\d)-(\d\d)$/.exec(value ?? '');
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month) ? { year, month, day } : null;
}

export function parseTime(value: string | null | undefined): [number, number] | null {
  const parts = /^([01]\d|2[0-3]):([0-5]\d)(?::\d\d)?$/.exec(value ?? '');
  return parts ? [Number(parts[1]), Number(parts[2])] : null;
}

export function today(): Day {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

// Making a formatter takes long on a phone.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function format(date: Date, locale: string | undefined, options: Intl.DateTimeFormatOptions): string {
  const key = `${locale}${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  // The grid is a Gregorian month everywhere, so its name has to be one too.
  if (!formatter) formatters.set(key, (formatter = new Intl.DateTimeFormat(locale, { calendar: 'gregory', ...options })));
  return formatter.format(date);
}

const SUNDAY = 'AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(' ');
const SATURDAY = 'AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' ');

/** The first day of the week where the locale is used. Phones do not tell JavaScript, so this is a table. */
export function firstWeekday(locale: string | undefined): number {
  const name = locale ?? new Intl.DateTimeFormat().resolvedOptions().locale;
  const region = /[-_]([A-Z]{2})(?=[-_]|$)/.exec(name)?.[1];
  if (region) return SUNDAY.includes(region) ? 0 : SATURDAY.includes(region) ? 6 : 1;
  return /^(en|he|hi|ja|ko|pt|th|zh)\b/.test(name) ? 0 : /^(ar|fa)\b/.test(name) ? 6 : 1;
}
