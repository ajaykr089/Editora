/** The date of a number in Excel: days since 1900, as the time on the wall. */
export function dateOf(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial < 1 || serial >= 2958466) return null;
  const days = Math.floor(serial);
  // Excel believes that there was a 29 February 1900.
  const date = new Date(1899, 11, 30 + (days < 60 ? days + 1 : days));
  // By the clock and not by adding: some days have 23 hours.
  date.setHours(0, 0, 0, Math.round((serial - days) * 86400000));
  return date;
}
