"use server";

import { refresh } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { requestCardAuthorization, verifyCardAuthorization } from "@/lib/credit";
import { secondsUntil, type InstallmentPlan } from "@/lib/credit-text";
import { payPaymentRequest, simulateCheckout } from "@/lib/kinko";
import { normalizePaymentCode } from "@/lib/payment-code";
import { PAYER_ERRORS, payerErrorMessage } from "@/lib/payment-errors";
import { safeExternalUrl } from "@/lib/redirects";

export type CheckoutActionState = { status: "idle" } | { status: "error"; error: string } | { status: "done" };

const FALLBACK = "We couldn't complete the payment. Please try again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The message and the code of an API error; anything unexpected gets the fallback. */
function explain(err: unknown): { error: string; code?: string } {
  unstable_rethrow(err);
  if (err instanceof ApiError && err.code && PAYER_ERRORS[err.code]) {
    return { error: payerErrorMessage(err.code, FALLBACK), code: err.code };
  }
  console.error("Checkout failed:", err);
  return { error: FALLBACK };
}

function failure(err: unknown): CheckoutActionState {
  return { status: "error", error: explain(err).error };
}

/**
 * Pays a live charge from the logged-in user's account, then sends them back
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

/**
 * Test mode charges only: pays without a Kinko account and returns to the
 * merchant. `installments` in the form simulates the Kinko credit card.
 */
export async function simulateCheckoutPayment(
  code: string,
  _prev: CheckoutActionState,
  formData: FormData,
): Promise<CheckoutActionState> {
  const normalized = normalizePaymentCode(code);
  if (!normalized) return { status: "error", error: PAYER_ERRORS.invalid_payment_code };

  let target: string | null;
  try {
    const checkout = await simulateCheckout(normalized, Number(formData.get("installments")) || undefined);
    target = safeExternalUrl(checkout.success_redirect_url);
  } catch (err) {
    return failure(err);
  }
  if (target) redirect(target);
  refresh();
  return { status: "done" };
}

export type CardStartState =
  | { status: "idle" }
  /** noCard: this account can't pay by card, so the page offers the other methods. */
  | { status: "error"; error: string; noCard: boolean; account: string; installments: number }
  | { status: "started"; id: string; secondsLeft: number; plan: InstallmentPlan };

/** Step 1 of a card payment: asks Kinko to show a code in the app of the card's owner. */
export async function startCardPayment(code: string, _prev: CardStartState, formData: FormData): Promise<CardStartState> {
  const account = String(formData.get("account") ?? "").trim();
  const installments = Number(formData.get("installments"));
  const fail = (error: string, noCard = false): CardStartState => ({ status: "error", error, noCard, account, installments });

  const normalized = normalizePaymentCode(code);
  if (!normalized) return fail(PAYER_ERRORS.invalid_payment_code);
  if (!UUID.test(account)) return fail("Enter your Kinko account number. You can copy it from your Kinko app.");

  try {
    const authorization = await requestCardAuthorization(normalized, { account_uuid: account, installments });
    return {
      status: "started",
      id: authorization.id,
      secondsLeft: secondsUntil(authorization.code_expires_at, Date.now()),
      plan: authorization.plan,
    };
  } catch (err) {
    const { error, code: errorCode } = explain(err);
    return fail(error, errorCode === "no_credit_card" || errorCode === "card_unavailable");
  }
}

export type VerifyState =
  | { status: "idle" }
  /** over: this attempt can't continue, the customer has to start again. */
  | { status: "error"; error: string; over: boolean }
  | { status: "verified"; secondsLeft: number };

/** Step 2: the code from the app, typed on this page. */
export async function verifyCardCode(code: string, id: string, _prev: VerifyState, formData: FormData): Promise<VerifyState> {
  const typed = String(formData.get("authorization_code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return { status: "error", error: "Enter the 6 digits shown in your Kinko app.", over: false };

  try {
    const authorization = await verifyCardAuthorization(code, id, typed);
    return { status: "verified", secondsLeft: secondsUntil(authorization.approval_expires_at, Date.now()) };
  } catch (err) {
    const { error, code: errorCode } = explain(err);
    return { status: "error", error, over: !!errorCode && errorCode !== "invalid_authorization_code" };
  }
}
