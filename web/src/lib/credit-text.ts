// Words and numbers of the credit products, shared by the checkout, the
// customer's card area and the authorization prompt. No I/O: unit tested.
import { currencyFormatter } from "./format.ts";

/** One way of paying a charge with the Kinko credit card (from the API). */
export type InstallmentPlan = {
  installments: number;
  /** Differs from installment_cents only by the cents that don't divide. */
  first_installment_cents: number;
  installment_cents: number;
  total_cents: number;
  interest_cents: number;
  interest_free: boolean;
};

export type CreditTerms = {
  monthly_rate_bps: number;
  late_fee_bps: number;
  overdraft_free_days: number;
  block_after_days: number;
  due_days: number[];
  closes_days_before_due: number;
  merchant_fee_bps: number;
};

export function money(cents: number, currency = "USD") {
  return currencyFormatter(currency).format(cents / 100);
}

/** 100 → "1%", 250 → "2.5%" */
export function percent(bps: number) {
  return `${bps / 100}%`;
}

/** "12 x $100.00", or "1 x $33.34 + 2 x $33.33" when the cents don't divide. */
export function installmentsText(plan: InstallmentPlan, currency = "USD") {
  if (plan.first_installment_cents === plan.installment_cents || plan.installments === 1) {
    return `${plan.installments} x ${money(plan.first_installment_cents, currency)}`;
  }
  return `1 x ${money(plan.first_installment_cents, currency)} + ${plan.installments - 1} x ${money(plan.installment_cents, currency)}`;
}

/** The interest is always stated next to the installments, with the total. */
export function interestText(plan: InstallmentPlan, currency = "USD") {
  if (plan.installments === 1) return "one payment, no interest";
  if (plan.interest_free) return "interest-free";
  return `with interest: total ${money(plan.total_cents, currency)}`;
}

export function planLabel(plan: InstallmentPlan, currency = "USD") {
  return `${installmentsText(plan, currency)} (${interestText(plan, currency)})`;
}

/** What not paying costs, in the customer's words. Shown before they agree to anything. */
export function lateInvoiceText(terms: CreditTerms) {
  return (
    `If an invoice is not paid by its due date, it gets a ${percent(terms.late_fee_bps)} late fee plus ` +
    `${percent(terms.monthly_rate_bps)} interest a month, charged by the day, and the card is blocked until you pay. ` +
    `After ${terms.block_after_days} days your account is blocked too.`
  );
}

export function overdraftText(terms: CreditTerms) {
  return (
    `The overdraft has no interest for the first ${terms.overdraft_free_days} days below zero. From day ` +
    `${terms.overdraft_free_days + 1} it costs ${percent(terms.monthly_rate_bps)} a month, charged by the day. ` +
    `After ${terms.block_after_days} days below zero your account is blocked until the debt is paid. ` +
    `Money you receive pays the overdraft first.`
  );
}

/** Whole seconds until an API timestamp, never negative. */
export function secondsUntil(iso: string | null, now: number) {
  return iso ? Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000)) : 0;
}

/** 65 → "1:05" */
export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

const DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** A calendar date from the API ("2027-01-10") → "Jan 10, 2027". */
export function day(date: string) {
  return DAY.format(new Date(`${date.slice(0, 10)}T12:00:00Z`));
}

/** 5 → "5th", 21 → "21st" */
export function ordinal(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** For `parameter_invalid` in the loan forms: Rails names API fields and cents there. */
export const LOAN_FIELDS_INVALID = "Check the amount and the months: they must be inside the limits shown.";
