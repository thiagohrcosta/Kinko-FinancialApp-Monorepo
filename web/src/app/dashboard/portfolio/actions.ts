"use server";

import { runAction, text, type FormState } from "@/lib/form-state";
import { LOAN_FIELDS_INVALID, money } from "@/lib/credit-text";
import { NO_DECISION, parseDecision } from "@/lib/decision";
import { parseAmountToCents } from "@/lib/format";
import {
  addInteraction, approveClientCredit, approveLoan, changeClientLimits, completeFollowUp, declineClientCredit, declineLoan, offerLoan, requestAccessBlock,
} from "@/lib/staff";

// Rails checks the role, the portfolio and the authority on every one of these.

const cents = (formData: FormData, name: string) => (text(formData, name) === "" ? NaN : Number(formData.get(name)));

/** Null when a limit is missing: sent as 0, it would take the client's credit away. */
function parseLimits(formData: FormData) {
  const card_limit_cents = cents(formData, "card_limit_cents");
  const overdraft_limit_cents = cents(formData, "overdraft_limit_cents");
  if (!Number.isInteger(card_limit_cents) || !Number.isInteger(overdraft_limit_cents)) return null;
  return { card_limit_cents, overdraft_limit_cents, reason: text(formData, "reason") };
}

const NO_LIMITS = { status: "error", error: "Choose both limits." } as const;

export async function decideCreditAction(clientId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const decision = parseDecision(formData);
  if (!decision) return NO_DECISION;
  if (decision === "decline") {
    return runAction(async () => {
      await declineClientCredit(clientId, text(formData, "reason"));
      return "Request declined.";
    });
  }
  const limits = parseLimits(formData);
  if (!limits) return NO_LIMITS;
  return runAction(async () => {
    const { application } = await approveClientCredit(clientId, limits);
    return application?.escalation ? "Above your authority: sent to the general manager." : "Approved. The client can use the card now.";
  });
}

export async function changeLimitsAction(clientId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const limits = parseLimits(formData);
  if (!limits) return NO_LIMITS;
  return runAction(async () => {
    await changeClientLimits(clientId, limits);
    return "Limits changed.";
  });
}

export async function offerLoanAction(clientId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const amount = parseAmountToCents(text(formData, "amount"));
  if (!amount) return { status: "error", error: "Enter a valid amount (e.g. 2,500.00)." };
  return runAction(async () => {
    const loan = await offerLoan(clientId, { kind: text(formData, "kind"), amount_cents: amount, months: Number(formData.get("months")), purpose: text(formData, "purpose") });
    if (loan.status === "pending_approval") return "Above your authority: sent to the general manager.";
    return `Offer sent: ${loan.months} x ${money(loan.installment_cents)}. The client sees it now.`;
  }, { parameter_invalid: LOAN_FIELDS_INVALID });
}

export async function decideLoanAction(loanId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const decision = parseDecision(formData);
  if (!decision) return NO_DECISION;
  return runAction(async () => {
    if (decision === "decline") {
      await declineLoan(loanId, text(formData, "reason"));
      return "Loan declined.";
    }
    const loan = await approveLoan(loanId);
    return loan.status === "pending_approval" ? "Above your authority: sent to the general manager." : "Approved. The offer is with the client.";
  });
}

export async function addInteractionAction(clientId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const kind = text(formData, "kind");
  const promised = text(formData, "promised");
  const promisedCents = promised ? parseAmountToCents(promised) : undefined;
  if (promisedCents === null) return { status: "error", error: "Enter a valid promised amount, or leave it empty." };
  return runAction(async () => {
    await addInteraction(clientId, { kind, body: text(formData, "body"), follow_up_on: text(formData, "follow_up_on") || undefined, promised_cents: promisedCents });
    return "Saved in the history.";
  });
}

export async function completeFollowUpAction(id: number, _prev: FormState, _formData: FormData): Promise<FormState> {
  void _formData;
  return runAction(async () => {
    await completeFollowUp(id);
    return "Done.";
  });
}

export async function requestBlockAction(clientId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(async () => {
    await requestAccessBlock(clientId, text(formData, "reason"));
    return "Sent. A general manager will decide.";
  });
}
