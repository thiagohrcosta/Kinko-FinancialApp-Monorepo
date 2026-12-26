// Every date is UTC, on every phone: the backend groups statements by UTC month
// and the web shows the same (AGENTS.md, section 1).
const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });

const DAY = format({ dateStyle: 'medium' });
const SHORT_DAY = format({ month: 'short', day: 'numeric' });
const HEADING = format({ weekday: 'long', month: 'short', day: 'numeric' });
const MONTH = format({ month: 'long', year: 'numeric' });
const TIME = format({ hour: 'numeric', minute: '2-digit' });

/** "Nov 8, 2026" */
export const day = (iso: string) => DAY.format(new Date(iso));
/** "Nov 8" */
export const shortDay = (iso: string) => SHORT_DAY.format(new Date(iso));
/** "1:40 AM" */
export const time = (iso: string) => TIME.format(new Date(iso));
/** "Nov 8, 2026, 1:40 AM UTC" */
export const dayAndTime = (iso: string) => `${day(iso)}, ${time(iso)} UTC`;
export const dayOfMonth = (iso: string) => new Date(iso).getUTCDate();

/** The current month as the API expects it: "2026-11". */
export const currentMonth = () => new Date().toISOString().slice(0, 7);

/** addMonths("2026-01", -1) → "2025-12" */
export function addMonths(month: string, count: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + count);
  return date.toISOString().slice(0, 7);
}

export const monthLabel = (key: string) => MONTH.format(new Date(`${key}-01T00:00:00Z`));

const DAY_MS = 86_400_000;

/** "Today", "Yesterday" or "Friday, Nov 6". */
export function dayHeading(iso: string, now = new Date()) {
  const daysAgo = Math.floor(now.getTime() / DAY_MS) - Math.floor(new Date(iso).getTime() / DAY_MS);
  if (daysAgo === 0) return 'Today';
  if (daysAgo === 1) return 'Yesterday';
  return HEADING.format(new Date(iso));
}
