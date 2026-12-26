"use server";

import { runAction, text, type FormState } from "@/lib/form-state";
import { LOAN_FIELDS_INVALID, money } from "@/lib/credit-text";
import { parseAmountToCents } from "@/lib/format";
import { acceptLoan, payInstallment, payOffLoan, refuseLoan, requestLoan, setLoanAutopay } from "@/lib/loans";

const MESSAGES = {
  insufficient_funds: "Your balance is too low. Loans are never paid with the overdraft: deposit first.",
  parameter_invalid: LOAN_FIELDS_INVALID,
  account_blocked: "Your account is blocked because of an overdue debt. Pay it first.",
};

export async function requestLoanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const amount = parseAmountToCents(text(formData, "amount"));
  if (!amount) return { status: "error", error: "Enter a valid amount (e.g. 2,500.00)." };
  return runAction(async () => {
    await requestLoan({ kind: text(formData, "kind"), amount_cents: amount, months: Number(formData.get("months")), purpose: text(formData, "purpose") });
    return "Request sent. We'll answer here.";
  }, MESSAGES);
}

export async function acceptLoanAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (formData.get("agree") !== "on") return { status: "error", error: "Read and accept the terms to continue." };
  return runAction(async () => {
    const loan = await acceptLoan(id, formData.get("autopay") === "on");
    return `Loan paid out: ${money(loan.principal_cents)}. Anything overdue or below zero was paid from it first.`;
  }, MESSAGES);
}

export async function refuseLoanAction(id: string, _prev: FormState, _formData: FormData): Promise<FormState> {
  void _formData;
  return runAction(async () => {
    await refuseLoan(id);
    return "You said no. Nothing was charged.";
  });
}

export async function payInstallmentAction(id: string, number: number, amount: number, _prev: FormState, _formData: FormData): Promise<FormState> {
  void _formData;
  return runAction(async () => {
    await payInstallment(id, number, amount);
    return `Installment ${number} is paid: ${money(amount)}.`;
  }, MESSAGES);
}

export async function payOffAction(id: string, amount: number, _prev: FormState, _formData: FormData): Promise<FormState> {
  void _formData;
  return runAction(async () => {
    await payOffLoan(id, amount);
    return "Your loan is paid off.";
  }, MESSAGES);
}

export async function autopayAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(async () => {
    const { autopay } = await setLoanAutopay(id, formData.get("autopay") === "on");
    return autopay ? "Automatic debit is on." : "Automatic debit is off.";
  });
}
