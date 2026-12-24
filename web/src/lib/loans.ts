import "server-only";
import { authFetch } from "./api";

export type LoanKind = "personal" | "financing";

export type LoanTerms = {
  products: { kind: LoanKind; monthly_rate_bps: number; min_months: number; max_months: number; min_cents: number; max_cents: number }[];
  late_fee_bps: number;
  late_monthly_rate_bps: number;
  offer_valid_days: number;
};

export type LoanSummary = {
  id: string;
  status: string;
  kind: LoanKind;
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
  activated_at: string | null;
  paid_at: string | null;
  created_at: string;
};

export type SchedulePart = { number: number; due_on: string; principal_cents: number; interest_cents: number; amount_cents: number };

export type Installment = SchedulePart & {
  status: "open" | "overdue" | "paid";
  late_charges_cents: number;
  paid_cents: number | null;
  paid_at: string | null;
};

export type CustomerLoan = LoanSummary & { reason: string | null; payoff_cents: number | null; installments: Installment[] };

const path = (id: string, action = "") => `/api/v1/loans/${encodeURIComponent(id)}${action}`;
const post = (url: string, body: unknown = {}) => authFetch<CustomerLoan>(url, { method: "POST", body: JSON.stringify(body) });

export const listLoans = () => authFetch<{ terms: LoanTerms; balance_cents: number; data: CustomerLoan[] }>("/api/v1/loans");
/** schedule: only before the client accepts; afterwards the installments are the schedule. */
export const getLoan = (id: string) => authFetch<CustomerLoan & { schedule: SchedulePart[] | null; balance_cents: number }>(path(id));
export const requestLoan = (input: { kind: string; amount_cents: number; months: number; purpose: string }) => post("/api/v1/loans", input);
export const acceptLoan = (id: string, autopay: boolean) => post(path(id, "/accept"), { autopay });
export const refuseLoan = (id: string) => post(path(id, "/refuse"));
export const payInstallment = (id: string, number: number) => post(path(id, `/installments/${number}/pay`));
export const payOffLoan = (id: string) => post(path(id, "/pay_off"));
export const setLoanAutopay = (id: string, autopay: boolean) =>
  authFetch<CustomerLoan>(path(id), { method: "PATCH", body: JSON.stringify({ autopay }) });
