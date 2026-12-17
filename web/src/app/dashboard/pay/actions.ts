"use server";

import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { payPaymentRequest, type PaymentResult } from "@/lib/kinko";
import { normalizePaymentCode } from "@/lib/payment-code";
import { PAYER_ERRORS, payerErrorMessage } from "@/lib/payment-errors";

export type PayState = { status: "idle" } | { status: "error"; error: string } | { status: "success"; result: PaymentResult };

const FALLBACK = "We couldn't complete the payment. Please try again.";

export async function pay(code: string): Promise<PayState> {
  const normalized = normalizePaymentCode(code);
  if (!normalized) return { status: "error", error: PAYER_ERRORS.invalid_payment_code };

  try {
    const result = await payPaymentRequest(normalized);
    refresh(); // balance and statement are fresh when navigating back
    return { status: "success", result };
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof ApiError && err.code && PAYER_ERRORS[err.code]) {
      return { status: "error", error: payerErrorMessage(err.code, FALLBACK) };
    }
    console.error("Payment failed:", err);
    return { status: "error", error: FALLBACK };
  }
}
