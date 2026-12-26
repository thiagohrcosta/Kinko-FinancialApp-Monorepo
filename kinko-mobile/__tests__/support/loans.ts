import type { Installment, LoanDetails, LoanTerms } from '@/services/loans';

export const terms: LoanTerms = {
  products: [
    { kind: 'personal', monthly_rate_bps: 100, min_months: 1, max_months: 24, min_cents: 100_00, max_cents: 20_000_00 },
    { kind: 'financing', monthly_rate_bps: 100, min_months: 6, max_months: 60, min_cents: 1_000_00, max_cents: 100_000_00 },
  ],
  late_fee_bps: 200,
  late_monthly_rate_bps: 100,
};

export const installment = (number: number, over: Partial<Installment> = {}): Installment => ({
  number, due_on: `2026-0${number + 1}-10`, interest_cents: 4_00, amount_cents: 42_24, status: 'open', late_charges_cents: 0, paid_cents: null, ...over,
});

export const loan = (over: Partial<LoanDetails> = {}): LoanDetails => ({
  id: 'l1', kind: 'personal', status: 'offered', purpose: 'Trip', principal_cents: 400_00, months: 10, monthly_rate_bps: 100, installment_cents: 42_24,
  total_cents: 422_33, interest_cents: 22_33, outstanding_cents: 0, autopay: false, offer_expires_at: '2026-01-17T23:30:00Z', reason: null, payoff_cents: null,
  settles_first_cents: 0, installments: [], schedule: null, terms, balance_cents: 500_00, ...over,
});
