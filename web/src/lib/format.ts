// The backend buckets and filters months in UTC (Rails' default Time.zone). To make
// dates, day headings and the "current month" match what the API returns, all
// formatting uses that same zone regardless of the Next server's time zone.
export const DISPLAY_TIME_ZONE = "UTC";
const LOCALE = "en-US";

// Building an Intl formatter is far more expensive than calling format() on one, and a
// page formats dozens of values (chart tooltips, statements, charge lists): build each once.
const currencyFormatters = new Map<string, Intl.NumberFormat>();

/** Shared Intl.NumberFormat for a currency (one instance per currency code). */
export function currencyFormatter(currency = "USD") {
  let fmt = currencyFormatters.get(currency);
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE, { style: "currency", currency });
    currencyFormatters.set(currency, fmt);
  }
  return fmt;
}

export function formatCurrency(value: number, currency = "USD") {
  return currencyFormatter(currency).format(value);
}

const DATE = new Intl.DateTimeFormat(LOCALE, { month: "short", day: "numeric", timeZone: DISPLAY_TIME_ZONE });
const TIME = new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit", timeZone: DISPLAY_TIME_ZONE });
const DAY_HEADING = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: DISPLAY_TIME_ZONE,
});
const MONTH_LABEL = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric", timeZone: DISPLAY_TIME_ZONE });

/** "Nov 6" */
export function formatDate(iso: string) {
  return DATE.format(new Date(iso));
}

/** "1:30 AM" */
export function formatTime(iso: string) {
  return TIME.format(new Date(iso));
}

/** Entry date (YYYY-MM-DD) in the display zone — used to group the statement by day. */
export function dayKey(iso: string) {
  return new Date(iso).toISOString().slice(0, 10); // DISPLAY_TIME_ZONE is UTC
}

/** "Friday, November 6" */
export function formatDayHeading(day: string) {
  return DAY_HEADING.format(new Date(`${day}T12:00:00Z`));
}

// Accepted (USD): "1234", "1234.5", "1234.56", "1,234.56", "1234,56" (comma decimal).
// Anything else — including "10.999" or "1.234" — is rejected instead of silently
// becoming a 1000x larger amount.
const AMOUNT_PATTERNS: { re: RegExp; normalize: (s: string) => string }[] = [
  { re: /^\d+(\.\d{1,2})?$/, normalize: (s) => s },
  { re: /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/, normalize: (s) => s.replace(/,/g, "") },
  { re: /^\d+,\d{1,2}$/, normalize: (s) => s.replace(",", ".") },
];

/** Parses the typed amount into integer cents; null if invalid or not positive. */
export function parseAmountToCents(raw: string): number | null {
  const input = raw.trim().replace(/^\$\s*/, "");
  const pattern = AMOUNT_PATTERNS.find((p) => p.re.test(input));
  if (!pattern) return null;
  const [int, dec = ""] = pattern.normalize(input).split(".");
  const cents = Number(int) * 100 + Number(dec.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/**
 * Masks a USD amount while it is typed: "1234567.8" → "1,234,567.8". Keeps only digits
 * and one decimal point with at most two decimals, so the result is always a shape
 * parseAmountToCents accepts (a trailing "." stays while the user types the cents).
 */
export function maskAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, "");
  if (!cleaned) return "";
  const dot = cleaned.indexOf(".");
  const intDigits = (dot === -1 ? cleaned : cleaned.slice(0, dot)).replace(/^0+(?=\d)/, "");
  const intPart = (intDigits || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (dot === -1) return intDigits ? intPart : "";
  const decimals = cleaned.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${decimals}`;
}

/** Month (YYYY-MM) in the display zone. */
export function monthKey(date: Date) {
  return date.toISOString().slice(0, 7); // DISPLAY_TIME_ZONE is UTC
}

export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(Date.UTC(y, m - 1 + delta, 1)));
}

/** "November 2026" */
export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return MONTH_LABEL.format(new Date(Date.UTC(y, m - 1, 15)));
}
