"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { ApiError } from "@/lib/api";
import { parseAmountToCents } from "@/lib/format";
import {
  cancelCharge,
  createApiKey,
  createCharge,
  redeliverWebhook,
  refundCharge,
  revokeApiKey,
  rotateWebhookSecret,
  saveCardSettings,
  saveWebhookEndpoint,
  simulateChargePayment,
  type Charge,
  type Mode,
} from "@/lib/kinko";

type ChargeValues = { amount: string; description: string; reference: string; expires: string; card: string; interestFree: string };

export type CreateChargeState =
  | { status: "idle" }
  | { status: "error"; error: string; values: ChargeValues }
  | { status: "success"; charge: Charge };

const EXPIRY_OPTIONS = new Set(["900", "3600", "86400", "604800"]);

function modeFrom(value: unknown): Mode {
  return value === "test" ? "test" : "live";
}

function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  if (err instanceof ApiError && err.status < 500) return err.message;
  console.error(fallback, err);
  return fallback;
}

export async function createChargeAction(_prev: CreateChargeState, formData: FormData): Promise<CreateChargeState> {
  const values = {
    amount: String(formData.get("amount") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    reference: String(formData.get("reference") ?? "").trim(),
    expires: String(formData.get("expires") ?? "86400"),
    // Empty: the store's card settings
    card: String(formData.get("card") ?? ""),
    interestFree: String(formData.get("interest_free") ?? ""),
  };
  const amountCents = parseAmountToCents(values.amount);
  if (!amountCents) return { status: "error", error: "Enter a valid amount greater than zero (e.g. 25.50).", values };
  if (!values.description) return { status: "error", error: "Enter a description.", values };

  try {
    const charge = await createCharge(
      {
        amount_cents: amountCents,
        description: values.description,
        ...(values.reference ? { external_reference: values.reference } : {}),
        expires_in: Number(EXPIRY_OPTIONS.has(values.expires) ? values.expires : "86400"),
        ...(values.card ? { max_installments: Number(values.card) } : {}),
        ...(values.interestFree ? { interest_free_installments: values.interestFree === "true" } : {}),
      },
      modeFrom(formData.get("mode")),
    );
    revalidatePath("/dashboard/merchant");
    return { status: "success", charge };
  } catch (err) {
    return { status: "error", error: message(err, "We couldn't create the charge. Please try again."), values };
  }
}

export async function cancelChargeAction(id: string, mode: Mode) {
  try {
    await cancelCharge(id, mode);
  } catch (err) {
    message(err, "Cancel failed");
  }
  revalidatePath("/dashboard/merchant");
}

/** Test mode only: pays the charge as if a customer had paid it. */
export async function simulateChargeAction(id: string) {
  try {
    await simulateChargePayment(id);
  } catch (err) {
    message(err, "Simulation failed");
  }
  revalidatePath("/dashboard/merchant");
}

export type RefundState = { status: "idle" } | { status: "error"; error: string } | { status: "refunded"; amount_cents: number };

const REFUND_ERRORS: Record<string, string> = {
  insufficient_funds_for_refund: "Your balance is too low to refund this amount.",
  refund_exceeds_amount: "That is more than what is left to refund.",
  not_refundable: "Only paid charges can be refunded.",
};

export async function refundChargeAction(
  id: string,
  mode: Mode,
  idempotencyKey: string,
  _prev: RefundState,
  formData: FormData,
): Promise<RefundState> {
  const rawAmount = String(formData.get("amount") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const amountCents = rawAmount ? parseAmountToCents(rawAmount) : undefined;
  if (rawAmount && !amountCents) return { status: "error", error: "Enter a valid amount, or leave it empty to refund everything." };

  try {
    const refund = await refundCharge(
      id,
      mode,
      { ...(amountCents ? { amount_cents: amountCents } : {}), ...(reason ? { reason } : {}) },
      idempotencyKey,
    );
    revalidatePath("/dashboard/merchant");
    return { status: "refunded", amount_cents: refund.amount_cents };
  } catch (err) {
    if (err instanceof ApiError && err.code && REFUND_ERRORS[err.code]) return { status: "error", error: REFUND_ERRORS[err.code] };
    return { status: "error", error: message(err, "We couldn't refund the charge. Please try again.") };
  }
}

export type CardSettingsState = { status: "idle" } | { status: "error"; error: string } | { status: "saved" };

export async function saveCardSettingsAction(_prev: CardSettingsState, formData: FormData): Promise<CardSettingsState> {
  try {
    await saveCardSettings({
      max_installments: Number(formData.get("max_installments")),
      interest_free_installments: formData.get("interest_free") !== "false",
    });
    revalidatePath("/dashboard/merchant/card");
    return { status: "saved" };
  } catch (err) {
    return { status: "error", error: message(err, "We couldn't save the settings. Please try again.") };
  }
}

export type ApiKeyState = { status: "idle" } | { status: "error"; error: string } | { status: "created"; name: string; secret: string };

export async function createApiKeyAction(_prev: ApiKeyState, formData: FormData): Promise<ApiKeyState> {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { status: "error", error: "Give the key a name (e.g. Production)." };
  try {
    const key = await createApiKey(name, formData.get("mode") !== "test");
    revalidatePath("/dashboard/merchant/developers");
    return { status: "created", name: key.name, secret: key.secret };
  } catch (err) {
    return { status: "error", error: message(err, "We couldn't create the key. Please try again.") };
  }
}

export async function revokeApiKeyAction(id: number) {
  try {
    await revokeApiKey(id);
  } catch (err) {
    message(err, "Revoke failed");
  }
  revalidatePath("/dashboard/merchant/developers");
}

/** `secret` is only present when the endpoint was just created: it is shown once. */
export type WebhookState =
  | { status: "idle" }
  | { status: "error"; error: string; url: string }
  | { status: "saved"; secret?: string };

export async function saveWebhookAction(_prev: WebhookState, formData: FormData): Promise<WebhookState> {
  const url = String(formData.get("url") ?? "").trim();
  if (!url) return { status: "error", error: "Enter the URL that will receive the webhooks.", url };
  try {
    const { endpoint } = await saveWebhookEndpoint(url);
    revalidatePath("/dashboard/merchant/developers");
    return { status: "saved", secret: endpoint.signing_secret };
  } catch (err) {
    return { status: "error", error: message(err, "We couldn't save the URL. Please try again."), url };
  }
}

export type RotateState = { status: "idle" } | { status: "error"; error: string } | { status: "rotated"; secret: string };

export async function rotateSecretAction(): Promise<RotateState> {
  try {
    const { endpoint } = await rotateWebhookSecret();
    revalidatePath("/dashboard/merchant/developers");
    return endpoint.signing_secret ? { status: "rotated", secret: endpoint.signing_secret } : { status: "idle" };
  } catch (err) {
    return { status: "error", error: message(err, "We couldn't rotate the secret. Please try again.") };
  }
}

export async function redeliverAction(deliveryId: string) {
  try {
    await redeliverWebhook(deliveryId);
  } catch (err) {
    message(err, "Resend failed");
  }
  revalidatePath("/dashboard/merchant/developers");
}
