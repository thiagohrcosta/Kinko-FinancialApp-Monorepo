import "server-only";
import { authFetch, publicFetch } from "./api";
import type { CreditTerms, InstallmentPlan } from "./credit-text";

// ---- Card payment on the hosted checkout (public: the payment code is the credential)

export type AuthorizationStatus = "awaiting_code" | "awaiting_approval" | "approved" | "denied" | "expired" | "failed";

export type CheckoutAuthorization = {
  id: string;
  status: AuthorizationStatus;
  code_expires_at: string;
  approval_expires_at: string | null;
  plan: InstallmentPlan;
};

function authorizationPath(code: string, id?: string) {
  const base = `/api/v1/checkout/${encodeURIComponent(code)}/card_authorizations`;
  return id ? `${base}/${encodeURIComponent(id)}` : base;
}

export function requestCardAuthorization(code: string, input: { account_uuid: string; installments: number }) {
  return publicFetch<CheckoutAuthorization>(authorizationPath(code), { method: "POST", body: JSON.stringify(input) });
}

export function getCheckoutAuthorization(code: string, id: string) {
  return publicFetch<CheckoutAuthorization>(authorizationPath(code, id));
}

export function verifyCardAuthorization(code: string, id: string, authorizationCode: string) {
  return publicFetch<CheckoutAuthorization>(`${authorizationPath(code, id)}/verify`, {
    method: "POST",
    body: JSON.stringify({ authorization_code: authorizationCode }),
  });
}

// ---- The same payment, seen by the card's owner in their Kinko session

export type CardAuthorization = CheckoutAuthorization & {
  /** Only while the checkout page is waiting for it. */
  code: string | null;
  merchant_name: string;
  description: string;
  currency: string;
  amount_cents: number;
  available_cents: number;
  within_limit: boolean;
  terms: CreditTerms;
};

/** has_card false: this customer can't receive authorizations, so there is nothing to poll. */
export function listCardAuthorizations() {
  return authFetch<{ has_card: boolean; data: CardAuthorization[] }>("/api/v1/card_authorizations");
}

export function decideCardAuthorization(id: string, decision: "approve" | "deny") {
  return authFetch<CardAuthorization>(`/api/v1/card_authorizations/${encodeURIComponent(id)}/${decision}`, { method: "POST" });
}

// ---- The customer's card and overdraft

export type InvoiceStatus = "open" | "closed" | "overdue" | "paid";

export type Invoice = {
  id: string;
  status: InvoiceStatus;
  closes_on: string;
  due_on: string;
  total_cents: number;
  paid_cents: number;
  outstanding_cents: number;
  /** Late fee and interest included in the total. */
  charges_cents: number;
  paid_at: string | null;
};

export type InvoiceLine = {
  id: number;
  kind: "installment" | "late_fee" | "interest" | "refund" | "carried_in" | "carried_out";
  description: string;
  /** Negative for refunds and credits. */
  amount_cents: number;
  installment_number: number | null;
  installments: number | null;
  created_at: string;
};

export type InvoicePayment = { id: number; amount_cents: number; source: "manual" | "autopay" | "settlement"; created_at: string };

export type CreditOverview = {
  terms: CreditTerms;
  application: {
    id: string;
    status: "pending" | "approved" | "declined";
    due_day: number;
    reason: string | null;
    created_at: string;
    decided_at: string | null;
  } | null;
  overdraft: {
    account_status: "active" | "blocked";
    balance_cents: number;
    limit_cents: number;
    used_cents: number;
    available_cents: number;
    negative_since: string | null;
    interest_starts_on: string | null;
    blocks_on: string | null;
  };
  card: {
    id: string;
    status: "active" | "blocked";
    limit_cents: number;
    used_cents: number;
    available_cents: number;
    due_day: number;
    autopay: boolean;
    current_invoice: Invoice | null;
    due_invoices: Invoice[];
  } | null;
};

export function getCreditOverview() {
  return authFetch<CreditOverview>("/api/v1/credit_card");
}

export function applyForCard(dueDay: number) {
  return authFetch<unknown>("/api/v1/credit_card/application", { method: "POST", body: JSON.stringify({ due_day: dueDay }) });
}

export function updateCard(input: { autopay?: boolean; due_day?: number }) {
  return authFetch<CreditOverview>("/api/v1/credit_card", { method: "PATCH", body: JSON.stringify(input) });
}

export function listInvoices() {
  return authFetch<{ data: Invoice[] }>("/api/v1/credit_card/invoices");
}

export function getInvoice(id: string) {
  return authFetch<Invoice & { lines: InvoiceLine[]; payments: InvoicePayment[] }>(
    `/api/v1/credit_card/invoices/${encodeURIComponent(id)}`,
  );
}

export function payInvoice(id: string, amountCents: number, idempotencyKey: string) {
  return authFetch<Invoice>(`/api/v1/credit_card/invoices/${encodeURIComponent(id)}/pay`, {
    method: "POST",
    body: JSON.stringify({ amount_cents: amountCents }),
    headers: { "Idempotency-Key": idempotencyKey },
  });
}

// ---- Admin (Rails answers 404 to everyone else)

export type ApplicationStatus = "pending" | "approved" | "declined";

export type AdminApplication = {
  id: string;
  status: ApplicationStatus;
  due_day: number;
  applicant_name: string;
  score_at_decision: number | null;
  card_limit_cents: number | null;
  overdraft_limit_cents: number | null;
  decision_reason: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
};

export type Score = {
  version: number;
  score: number;
  points: Record<string, number>;
  penalties: Record<string, number>;
  inputs: { average_monthly_income_cents: number; average_balance_cents: number; account_age_months: number; months_with_income: number };
  flags: { insufficient_history: boolean };
  suggested_limit_cents: number;
  months: { month: string; income_cents: number; spending_cents: number }[];
};

export type AdminApplicationDetail = AdminApplication & {
  applicant: {
    name: string;
    email: string;
    user_type: "individual" | "business";
    business_name: string | null;
    business_sector: string | null;
    city: string | null;
    state: string | null;
    customer_since: string;
  };
  score: Score;
  account: { status: "active" | "blocked"; balance_cents: number; opened_at: string };
  allowed_limits_cents: number[];
  can_decide: boolean;
};

export type AdminCard = {
  id: string;
  customer_name: string;
  status: string;
  account_status: "active" | "blocked";
  limit_cents: number;
  debt_cents: number;
  available_cents: number;
  overdraft_limit_cents: number;
  balance_cents: number;
  overdue_cents: number;
  allowed_limits_cents: number[];
};

export function listApplications(status: ApplicationStatus) {
  return authFetch<{ data: AdminApplication[] }>(`/api/v1/admin/credit_applications?status=${status}`);
}

export function getApplication(id: string) {
  return authFetch<AdminApplicationDetail>(`/api/v1/admin/credit_applications/${encodeURIComponent(id)}`);
}

export type Limits = { card_limit_cents: number; overdraft_limit_cents: number };

export function approveApplication(id: string, input: Limits & { reason?: string }) {
  return authFetch<AdminApplication>(`/api/v1/admin/credit_applications/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function declineApplication(id: string, reason: string) {
  return authFetch<AdminApplication>(`/api/v1/admin/credit_applications/${encodeURIComponent(id)}/decline`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function listCards() {
  return authFetch<{ data: AdminCard[] }>("/api/v1/admin/credit_cards");
}

export function changeLimits(cardId: string, input: Limits & { reason: string }) {
  return authFetch<AdminCard>(`/api/v1/admin/credit_cards/${encodeURIComponent(cardId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}
