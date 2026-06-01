/** Times are stored in UTC and always shown in the user's own time zone. */
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const DATE_TIME = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const LONG_DAY = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));

/** A calendar day such as 2026-05-01 has no time zone, so it is read as local midnight. */
const localDay = (day: string) => new Date(`${day}T00:00:00`);
export const formatDay = (day: string) => DAY.format(localDay(day));
export const formatLongDay = (day: string) => LONG_DAY.format(localDay(day));

/** The user's calendar day, as 2026-05-01. toISOString would give the day in UTC. */
export function toDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The last days including today: 7 means today and the six days before. */
export function lastDays(count: number, now = new Date()): { from: string; to: string } {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - count + 1);
  return { from: toDay(from), to: toDay(now) };
}
