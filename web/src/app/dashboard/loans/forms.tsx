"use client";

import { money } from "@/lib/credit-text";
import type { LoanTerms } from "@/lib/loans";
import { ActionForm } from "../_components/staff-forms";
import { LoanFields } from "../_components/loan-fields";
import { acceptLoanAction, autopayAction, payInstallmentAction, payOffAction, refuseLoanAction, requestLoanAction } from "./actions";

export function RequestLoanForm({ terms }: { terms: LoanTerms }) {
  return (
    <ActionForm action={requestLoanAction} button="Ask for this loan">
      <LoanFields terms={terms} />
    </ActionForm>
  );
}

function Autopay({ defaultChecked }: { defaultChecked: boolean }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="autopay" defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-[#d01c1c]" />
      <span>Debit each installment from my account on its due date, when I have the balance.</span>
    </label>
  );
}

export function AcceptLoanForm({ id, principal }: { id: string; principal: number }) {
  return (
    <ActionForm action={acceptLoanAction.bind(null, id)} button={`Accept this loan: ${money(principal)}`} question={`Accept this loan of ${money(principal)}?`}>
      <Autopay defaultChecked />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="agree" required className="mt-0.5 size-4 accent-[#d01c1c]" />
        <span>I read the installments, the total and what a late payment costs.</span>
      </label>
    </ActionForm>
  );
}

export function RefuseLoanForm({ id, label }: { id: string; label: string }) {
  return <ActionForm action={refuseLoanAction.bind(null, id)} button={label} tone="outline" question={`${label}?`} />;
}

export function PayInstallmentForm({ id, number, amount }: { id: string; number: number; amount: number }) {
  return <ActionForm action={payInstallmentAction.bind(null, id, number, amount)} button={`Pay installment ${number}: ${money(amount)}`} question={`Pay installment ${number}, ${money(amount)}, from your account?`} />;
}

export function PayOffForm({ id, amount }: { id: string; amount: number }) {
  return <ActionForm action={payOffAction.bind(null, id, amount)} button={`Pay everything: ${money(amount)}`} tone="outline" question={`Pay ${money(amount)} and finish this loan?`} />;
}

export function AutopayForm({ id, autopay }: { id: string; autopay: boolean }) {
  return (
    <ActionForm action={autopayAction.bind(null, id)} button="Save" tone="outline">
      <Autopay defaultChecked={autopay} />
    </ActionForm>
  );
}
