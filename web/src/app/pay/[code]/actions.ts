"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { payPaymentRequest, simulateCheckout } from "@/lib/kinko";
import { normalizePaymentCode } from "@/lib/payment-code";
import { PAYER_ERRORS, payerErrorMessage } from "@/lib/payment-errors";
import { safeExternalUrl } from "@/lib/redirects";

export type CheckoutActionState = { status: "idle" } | { status: "error"; error: string } | { status: "done" };

const FALLBACK = "We couldn't complete the payment. Please try again.";

function failure(err: unknown): CheckoutActionState {
  unstable_rethrow(err);
  if (err instanceof ApiError && err.code && PAYER_ERRORS[err.code]) {
    return { status: "error", error: payerErrorMessage(err.code, FALLBACK) };
  }
  console.error("Checkout failed:", err);
  return { status: "error", error: FALLBACK };
}

/**
 * Pays a live charge from the logged-in user's balance, then sends them back
 * to the merchant (success_url). Without a success_url the page shows the
 * receipt instead.
 */
export async function payCheckout(code: string): Promise<CheckoutActionState> {
  const normalized = normalizePaymentCode(code);
  if (!normalized) return { status: "error", error: PAYER_ERRORS.invalid_payment_code };

  let target: string | null;
  try {
    const result = await payPaymentRequest(normalized);
    target = safeExternalUrl(result.success_redirect_url);
  } catch (err) {
    return failure(err);
  }
  if (target) redirect(target);
  refresh();
  return { status: "done" };
}

/** Test mode charges only: pays without a Kinko account and returns to the merchant. */
export async function simulateCheckoutPayment(code: string): Promise<CheckoutActionState> {
  const normalized = normalizePaymentCode(code);
  if (!normalized) return { status: "error", error: PAYER_ERRORS.invalid_payment_code };

  let target: string | null;
  try {
    const checkout = await simulateCheckout(normalized);
    target = safeExternalUrl(checkout.success_redirect_url);
  } catch (err) {
    return failure(err);
  }
  if (target) redirect(target);
  refresh();
  return { status: "done" };
}
