import type { Transaction } from '@/services/get-transactions';
import { addMonths, currentMonth, day, dayAndTime, dayHeading, monthLabel } from '@/utils/dates';
import { money, parseAmountToCents, percent } from '@/utils/money';
import { formatPaymentCode } from '@/utils/payment-code';
import { getIconForTransaction, getTransactionTitle } from '@/utils/transactions';

// The tests run in New York (package.json): a UTC date must not become the day before.
it('runs where UTC and local days differ', () => expect(new Date('2026-01-01T00:00:00Z').getDate()).toBe(31));

it('shows dates in UTC', () => {
  expect(day('2026-11-01')).toBe('Nov 1, 2026');
  expect(dayAndTime('2026-11-08T01:40:00Z')).toBe('Nov 8, 2026, 1:40 AM UTC');
  expect(monthLabel('2026-11')).toBe('November 2026');
});

it('uses the UTC month, as the backend does', () => {
  const now = new Date('2026-01-01T02:00:00Z'); // still December in New York
  jest.useFakeTimers({ now });
  expect(currentMonth()).toBe('2026-01');
  jest.useRealTimers();
  expect(addMonths('2026-01', -1)).toBe('2025-12');
  expect(addMonths('2025-12', 1)).toBe('2026-01');
});

it('names the last days', () => {
  const now = new Date('2026-11-08T01:00:00Z');
  expect(dayHeading('2026-11-08T00:10:00Z', now)).toBe('Today');
  expect(dayHeading('2026-11-07T23:50:00Z', now)).toBe('Yesterday');
  expect(dayHeading('2026-11-06T23:50:00Z', now)).toBe('Friday, Nov 6');
});

it('writes money and rates', () => {
  expect(money(-123456)).toBe('-$1,234.56');
  expect(money(100, 'EUR')).toBe('€1.00');
  expect(percent(150)).toBe('1.5%');
});

it.each([['2,500.00', 250000], ['$ 10', 1000], ['10.5', 1050], ['1.234', null], ['10.999', null], ['0', null], ['', null], ['99999999999999999', null]])('reads the amount %s', (raw, cents) => {
  expect(parseAmountToCents(raw)).toBe(cents);
});

it('formats a payment code', () => {
  expect(formatPaymentCode('KNK1AB')).toBe('KNK1 AB');
  expect(formatPaymentCode('')).toBe('');
});

describe('statement lines', () => {
  const line = (over: Partial<Transaction>): Transaction => ({ id: 1, amount_cents: 1, entry_type: 'debit', description: '', created_at: '', currency: 'USD', ...over });

  it.each([
    [{ counterparty_type: 'individual' as const }, 'person'],
    [{ counterparty_type: 'business' as const, counterparty_sector: 'Retail' }, 'storefront'],
    [{ counterparty_type: 'business' as const, description: 'Pizza' }, 'fastfood'],
    [{ description: 'Deposit from card' }, 'account-balance-wallet'],
    [{ description: 'Unknown' }, 'receipt-long'],
  ])('has an icon (%#)', (over, icon) => expect(getIconForTransaction(line(over))).toBe(icon));

  it('has a title', () => {
    expect(getTransactionTitle(line({ description: 'Fee' }))).toBe('Fee');
    expect(getTransactionTitle(line({ counterparty_name: 'Bo' }))).toBe('Transfer to Bo');
    expect(getTransactionTitle(line({ counterparty_name: 'Bo', entry_type: 'credit' }))).toBe('Received from Bo');
    expect(getTransactionTitle(line({}))).toBe('Transaction');
  });
});
