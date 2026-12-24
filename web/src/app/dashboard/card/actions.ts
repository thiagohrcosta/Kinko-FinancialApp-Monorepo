"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { applyForCard, decideCardAuthorization, payInvoice, updateCard } from "@/lib/credit";
import { money, planLabel } from "@/lib/credit-text";
import { parseAmountToCents } from "@/lib/format";
import { PAYER_ERRORS } from "@/lib/payment-errors";

export type FormState = { status: "idle" } | { status: "error"; error: string } | { status: "done"; message: string };

function explain(err: unknown, fallback: string): string {
  unstable_rethrow(err);
  if (err instanceof ApiError && err.status < 500) return (err.code && PAYER_ERRORS[err.code]) || err.message;
  console.error(fallback, err);
  return fallback;
}

export type DecisionState = { ok: boolean; denied: boolean; message: string };

/** The customer's yes or no to a card purchase. Rails checks it is their card and settles it. */
export async function decideAuthorizationAction(id: string, decision: "approve" | "deny"): Promise<DecisionState> {
  const denied = decision !== "approve";
  try {
    const { plan, currency, merchant_name } = await decideCardAuthorization(id, denied ? "deny" : "approve");
    if (denied) return { ok: false, denied, message: "Nothing was charged to your card." };
    return { ok: true, denied, message: `${merchant_name} was paid. On your card: ${planLabel(plan, currency)}.` };
  } catch (err) {
    return { ok: false, denied: false, message: explain(err, "We couldn't record your answer. Please try again.") };
  }
}

export async function applyAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (formData.get("agree") !== "on") return { status: "error", error: "Read and accept the terms to continue." };
  try {
    await applyForCard(Number(formData.get("due_day")));
    refresh();
    return { status: "done", message: "Request sent. We'll analyze it and answer here." };
  } catch (err) {
    return { status: "error", error: explain(err, "We couldn't send your request. Please try again.") };
  }
}

export async function saveCardSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await updateCard({ autopay: formData.get("autopay") === "on", due_day: Number(formData.get("due_day")) });
    refresh();
    return { status: "done", message: "Saved." };
  } catch (err) {
    return { status: "error", error: explain(err, "We couldn't save your settings. Please try again.") };
  }
}

export async function payInvoiceAction(
  invoiceId: string,
  idempotencyKey: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const amountCents = parseAmountToCents(String(formData.get("amount") ?? ""));
  if (!amountCents) return { status: "error", error: "Enter a valid amount greater than zero (e.g. 25.50)." };
  try {
    const invoice = await payInvoice(invoiceId, amountCents, idempotencyKey);
    refresh();
    const rest = invoice.outstanding_cents > 0 ? ` ${money(invoice.outstanding_cents)} left on this invoice.` : " This invoice is fully paid.";
    return { status: "done", message: `You paid ${money(amountCents)}.${rest}` };
  } catch (err) {
    return { status: "error", error: explain(err, "We couldn't pay the invoice. Please try again.") };
  }
}
