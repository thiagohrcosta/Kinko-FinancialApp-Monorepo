import { get, patch, post } from './api';

// Rails decides and calculates everything about a loan. The app shows it and asks.

export type LoanKind = 'personal' | 'financing';
export type LoanStatus = 'requested' | 'pending_approval' | 'offered' | 'active' | 'paid' | 'declined' | 'refused' | 'expired';

export type LoanTerms = {
  products: { kind: LoanKind; monthly_rate_bps: number; min_months: number; max_months: number; min_cents: number; max_cents: number }[];
  late_fee_bps: number;
  late_monthly_rate_bps: number;
};

export type SchedulePart = { number: number; due_on: string; interest_cents: number; amount_cents: number };

export type Installment = SchedulePart & {
  status: 'open' | 'overdue' | 'paid';
  late_charges_cents: number;
  paid_cents: number | null;
};

export type Loan = {
  id: string;
  kind: LoanKind;
  status: LoanStatus;
  purpose: string;
  principal_cents: number;
  months: number;
  monthly_rate_bps: number;
  installment_cents: number;
  total_cents: number;
  interest_cents: number;
  outstanding_cents: number;
  autopay: boolean;
  offer_expires_at: string | null;
  reason: string | null;
  payoff_cents: number | null;
  /** Before accepting: the part that goes straight to an overdraft in use and overdue invoices. */
  settles_first_cents: number | null;
  installments: Installment[];
};

/** schedule: only before the customer accepts; afterwards the installments are the schedule. */
export type LoanDetails = Loan & { schedule: SchedulePart[] | null; terms: LoanTerms; balance_cents: number };
export type LoanList = { terms: LoanTerms; balance_cents: number; data: Loan[] };

export const LOAN_KINDS: Record<LoanKind, string> = { personal: 'Personal loan', financing: 'Financing' };

export const LOAN_STATUSES: Record<LoanStatus, string> = {
  requested: 'In review',
  pending_approval: 'In review',
  offered: 'Your answer needed',
  active: 'Active',
  paid: 'Paid',
  declined: 'Declined',
  refused: 'You said no',
  expired: 'Expired',
};

const change = {
  messages: {
    insufficient_funds: 'Your balance is too low. Loans are never paid with the overdraft: deposit first.',
    account_blocked: 'Your account is blocked because of an overdue debt. Pay it first.',
    loan_amount_changed: 'The amount changed since you opened this screen. Check the new one and try again.',
    loan_not_open: 'This loan changed since you opened this screen.',
    loan_offer_expired: 'This offer expired. Ask for a new one.',
    loan_proposal_exists: 'You already have a loan request or an offer waiting for an answer.',
    earlier_installment_unpaid: 'Pay the earlier installment first.',
  },
  fallback: "We couldn't save it. Please try again.",
  offline: "We couldn't confirm it with the server. Check your loan before trying again.",
};

const path = (id: string, action = '') => `/loans/${encodeURIComponent(id)}${action}`;

export const getLoans = () => get<LoanList>('/loans', { fallback: "We couldn't load your loans." });
export const getLoan = (id: string) => get<LoanDetails>(path(id), { messages: { resource_missing: "We couldn't find this loan." }, fallback: "We couldn't load this loan." });
export const requestLoan = (input: { kind: LoanKind; amount_cents: number; months: number; purpose: string }) => post<Loan>('/loans', input, change);
export const acceptLoan = (id: string, autopay: boolean) => post<Loan>(path(id, '/acceptance'), { autopay }, change);
export const refuseLoan = (id: string) => post<Loan>(path(id, '/refusal'), null, change);
export const setLoanAutopay = (id: string, autopay: boolean) => patch<Loan>(path(id), { autopay }, change);

/** expectedCents: what the customer confirmed. Rails refuses the payment if it is no longer that. */
export const payInstallment = (id: string, number: number, expectedCents: number) =>
  post<Loan>(path(id, `/installments/${number}/payment`), { expected_cents: expectedCents }, change);
export const payOffLoan = (id: string, expectedCents: number) => post<Loan>(path(id, '/payoff'), { expected_cents: expectedCents }, change);
