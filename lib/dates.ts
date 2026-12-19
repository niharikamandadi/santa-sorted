// Dates are plain "YYYY-MM-DD" text with no time or time zone, so 24 December
// is 24 December for everyone. Counting in UTC avoids daylight-saving surprises.

const DAY = 24 * 60 * 60 * 1000;

/** The day as a number, or null if the text isn't a real calendar date. */
function dayNumber(date: string): number | null {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!parts) return null;
  const time = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  // Date.UTC quietly turns 30 February into 1 March, so check it round-trips.
  return new Date(time).toISOString().startsWith(date) ? time / DAY : null;
}

/** Whole days from one date to another, or null if either isn't a real date. */
export function daysBetween(from: string, to: string): number | null {
  const start = dayNumber(from);
  const end = dayNumber(to);
  return start === null || end === null ? null : end - start;
}

/** Today's date on this device. */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
