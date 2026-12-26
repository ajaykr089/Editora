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

const numbers = new Map<string, Intl.NumberFormat>();
/** A year or a minute in the digits of the locale. */
export function digits(number: number, locale: string | undefined, minimumIntegerDigits: 1 | 2 = 1): string {
  const key = `${locale} ${minimumIntegerDigits}`;
  let formatter = numbers.get(key);
  if (!formatter) numbers.set(key, (formatter = new Intl.NumberFormat(locale, { minimumIntegerDigits, useGrouping: false })));
  return formatter.format(number);
}

const dayOf = (date: Date): Day => ({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() });
export const today = () => dayOf(new Date());
export const shift = (day: Day, by: number) => dayOf(dateOf({ ...day, day: day.day + by }));

/**
 * The calendar goes into the language tag. As an option, Hermes ignores `gregory` on the iPhone, leaves out the era of a
 * year, and throws for names of two words, such as `islamic-umalqura`, on Android.
 */
function formatterFor(locale: string | undefined, calendar: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const [tag, extension] = (locale ?? new Intl.DateTimeFormat().resolvedOptions().locale).split('-u-');
  const within = (name: string) => new Intl.DateTimeFormat(`${tag}-u-ca-${name}${extension ? `-${extension}` : ''}`, options);
  try {
    return within(calendar);
  } catch {
    // Not the name of a calendar.
    return within('gregory');
  }
}

// Making a formatter takes long on a phone.
const formatters = new Map<string, Intl.DateTimeFormat>();
export function format(date: Date, locale: string | undefined, { calendar = 'gregory', ...options }: Intl.DateTimeFormatOptions): string {
  const key = `${locale} ${calendar} ${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  // Some locales have another calendar of their own. The one asked for has to be used in the grid and in its names.
  if (!formatter) formatters.set(key, (formatter = formatterFor(locale, calendar, options)));
  return formatter.format(date);
}

// Every calendar the phone knows works with only the number a day has in its month: a month starts where that is 1.
// `calendar` is a name of `Intl`, such as `persian`. Without one it is the Gregorian calendar.
function numberOf(day: Day, calendar?: string): number {
  return (calendar && Number(format(dateOf(day), 'en-u-nu-latn', { calendar, day: 'numeric' }).replace(/\D/g, ''))) || day.day;
}

export const monthStart = (day: Day, calendar?: string) => shift(day, 1 - numberOf(day, calendar));

/** How many days the month has that begins with `start`. The last month of the Ethiopic and Coptic year has 5 or 6. */
export const monthLength = (start: Day, calendar?: string) => [28, 29, 30, 31, 32, 5, 6].find((days) => numberOf(shift(start, days), calendar) === 1) ?? 30;

export const nextMonth = (start: Day, calendar?: string) => shift(start, monthLength(start, calendar));
export const previousMonth = (start: Day, calendar?: string) => monthStart(shift(start, -1), calendar);

export const yearName = (day: Day, locale?: string, calendar?: string) => (calendar ? format(dateOf(day), locale, { calendar, year: 'numeric' }) : digits(day.year, locale));

/** The first month of the year `start` is in, and how many months come before `start`. */
function yearStart(start: Day, calendar?: string): [Day, number] {
  const name = yearName(start, 'en', calendar);
  let first = start;
  let index = 0;
  for (; index < 13; index++) {
    const before = previousMonth(first, calendar);
    if (yearName(before, 'en', calendar) !== name) break;
    first = before;
  }
  return [first, index];
}

/** The years around the month `start`, as steps from its own year (0). */
export function yearsAround(start: Day, from: Day, to: Day, locale?: string, calendar?: string) {
  const length = calendar?.startsWith('islamic') ? 354.367 : 365.2425;
  const [first, index] = yearStart(start, calendar);
  // From the middle of a year, whole years lead to the middle of others, also where years differ by a month.
  const middle = shift(first, 180);
  const at = (step: number) => shift(middle, Math.round(step * length));
  const stepOf = (day: Day) => {
    const near = Math.round((dateOf(day).getTime() - dateOf(middle).getTime()) / 864e5 / length);
    const name = yearName(day, 'en', calendar);
    return [near, near - 1, near + 1].find((step) => yearName(at(step), 'en', calendar) === name) ?? near;
  };
  const low = Math.min(0, stepOf(from));
  return {
    years: Array.from({ length: Math.max(0, stepOf(to)) - low + 1 }, (_, step) => ({ value: low + step, label: yearName(at(low + step), locale, calendar) })),
    /** The same month in another year, or its last one. */
    monthIn(step: number): Day {
      let [month] = yearStart(monthStart(at(step), calendar), calendar);
      const name = yearName(month, 'en', calendar);
      for (let left = index; left > 0; left--) {
        const next = nextMonth(month, calendar);
        if (yearName(next, 'en', calendar) !== name) break;
        month = next;
      }
      return month;
    },
  };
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
