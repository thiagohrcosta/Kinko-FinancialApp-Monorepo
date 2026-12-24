"use client";

import { money, overdraftText, type CreditTerms } from "@/lib/credit-text";
import { parseAmountToCents } from "@/lib/format";

/** What the warning needs to know about the account that pays. */
export type OverdraftInfo = { balanceCents: number; availableCents: number; terms: CreditTerms };

/** Before the customer sends money: says if the typed amount uses the overdraft, and what that costs. */
export function OverdraftWarning({ amount, info }: { amount: string; info: OverdraftInfo }) {
  const cents = parseAmountToCents(amount);
  if (!cents || cents <= info.balanceCents || cents > info.availableCents) return null;
  const used = cents - Math.max(info.balanceCents, 0);
  return (
    <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <strong>This uses {money(used)} of your overdraft.</strong> {overdraftText(info.terms)}
    </p>
  );
}
