import { keep, useKept } from './storage';

export interface PartRow {
  id: string;
  /** Such as `2026-12-28`. */
  day: string;
  jobId: string;
  name: string;
  count: number;
  price: number;
}
export interface HoursRow {
  id: string;
  day: string;
  person: string;
  jobId: string;
  hours: number;
}

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
/** The last five working days, the newest last. */
function lastDays(): string[] {
  const days: string[] = [];
  for (const date = new Date(); days.length < 5; date.setDate(date.getDate() - 1)) if (date.getDay() % 6) days.unshift(iso(date));
  return days;
}

function sampleParts(): PartRow[] {
  const day = lastDays();
  return [
    { id: 'p1', day: day[0], jobId: '1040', name: 'Thermostat T-20', count: 1, price: 64.9 },
    { id: 'p2', day: day[1], jobId: '1044', name: 'Copper pipe 15 mm, 1 m', count: 6, price: 7.4 },
    { id: 'p3', day: day[1], jobId: '1044', name: 'Water heater 80 l', count: 1, price: 389 },
    { id: 'p4', day: day[3], jobId: '1041', name: 'Burner seal', count: 1, price: 12.5 },
    { id: 'p5', day: day[3], jobId: '1041', name: 'Flame sensor', count: 1, price: 38 },
    { id: 'p6', day: day[4], jobId: '1042', name: 'Sealing compound', count: 3, price: 9.8 },
    { id: 'p7', day: day[4], jobId: '1046', name: 'LED lamp', count: 12, price: 5.6 },
  ];
}
function sampleHours(): HoursRow[] {
  const day = lastDays();
  const worked: [person: string, hours: number[], jobId: string][] = [
    ['jose', [7.5, 6, 8.5, 7, 4], '1041'],
    ['priya', [8, 7.5, 6, 8, 5], '1044'],
    ['sam', [6, 8, 7, 5.5, 2.5], '1046'],
  ];
  return worked.flatMap(([person, hours, jobId]) => hours.map((value, index) => ({ id: `${person}${index}`, day: day[index], person, jobId, hours: value })));
}

const isRows = (stored: unknown): stored is { id: string }[] => Array.isArray(stored) && stored.every((row) => typeof row?.id === 'string');
export const parts = keep<PartRow[]>('parts', (stored) => (isRows(stored) ? (stored as PartRow[]) : sampleParts()));
export const hours = keep<HoursRow[]>('hours', (stored) => (isRows(stored) ? (stored as HoursRow[]) : sampleHours()));
export const useParts = () => useKept(parts);
export const useHours = () => useKept(hours);
export function resetCosts() {
  parts.set(sampleParts());
  hours.set(sampleHours());
}

const sum = (values: number[]) => Math.round(values.reduce((all, value) => all + value, 0) * 100) / 100;
/** The newest five days that somebody worked on. */
export const daysOf = (rows: HoursRow[]) => [...new Set(rows.map(({ day }) => day))].sort().slice(-5);
export const hoursOf = (rows: HoursRow[], person: string, day: string) => sum(rows.filter((row) => row.person === person && row.day === day).map((row) => row.hours));
export const costOf = (rows: PartRow[]) => sum(rows.map(({ count, price }) => count * price));
export const weekday = (day: string) => new Date(`${day}T12:00`).toLocaleDateString([], { weekday: 'short' });
