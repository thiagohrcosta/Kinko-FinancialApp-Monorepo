const formatters = new Map<string, Intl.NumberFormat>();

/** 123456 → "$1,234.56". Money is integer cents everywhere; this is the only conversion. */
export function money(cents: number, currency = 'USD') {
  let formatter = formatters.get(currency);
  if (!formatter) {
    formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency });
    formatters.set(currency, formatter);
  }
  return formatter.format(cents / 100);
}

/** 150 → "1.5%" */
export const percent = (bps: number) => `${bps / 100}%`;

// The same shapes the web accepts. "10.999" and "1.234" are refused instead of
// silently becoming a much larger amount.
const AMOUNT = /^(\d+|\d{1,3}(,\d{3})+)(\.(\d{1,2}))?$/;

/** "2,500.00" → 250000; null when it isn't a positive amount. */
export function parseAmountToCents(raw: string): number | null {
  const match = AMOUNT.exec(raw.trim().replace(/^\$\s*/, ''));
  if (!match) return null;
  const cents = Number(match[1].replace(/,/g, '')) * 100 + Number((match[4] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
