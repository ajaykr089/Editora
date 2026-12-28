// Dates are 'YYYY-MM-DD' and times 'HH:MM'. A birthday stays the same day in every time zone that way.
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

const dayOf = (date: Date): Day => ({ year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() });
export const today = () => dayOf(new Date());
export const shift = (day: Day, by: number) => dayOf(dateOf({ ...day, day: day.day + by }));

/** A fixed day, or one counted from today: `today`, `today+14`, `today-6m`, `today-18y`. */
export const BOUND = /^today(?:([+-]\d{1,5})([dmy])?)?$/;
export const isBound = (value: unknown) => typeof value === 'string' && (BOUND.test(value) || !!parseDay(value));

export function dayFor(bound: string, now: Day): string {
  const parts = BOUND.exec(bound);
  if (!parts) return bound;
  const by = Number(parts[1] ?? 0);
  if (!parts[2] || parts[2] === 'd') return toISO(shift(now, by));
  const months = now.year * 12 + now.month - 1 + by * (parts[2] === 'y' ? 12 : 1);
  const year = Math.floor(months / 12);
  const month = months - year * 12 + 1;
  // Someone born on 29 February has a birthday in every year.
  return toISO({ year, month, day: Math.min(now.day, daysIn(year, month)) });
}
