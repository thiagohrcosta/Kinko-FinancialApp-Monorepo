import "server-only";
import { authFetch, publicFetch } from "./api";
import type { Role } from "./session";
import type { CreditTerms, InstallmentPlan } from "./credit-text";

export type LoginResponse = {
  token: string;
  user: { id: number; email: string; full_name: string; user_type: "individual" | "business"; role: Role };
};

export type Balance = {
  account_uuid: string;
  balance: string;
  income: number;
  expenses: number;
  period: string;
  status: "active" | "blocked";
  /** Negative while the overdraft is in use. */
  balance_cents: number;
  overdraft_limit_cents: number;
  overdraft_used_cents: number;
  /** Balance plus what is left of the overdraft; 0 while the account is blocked. */
  available_cents: number;
};

export type Transaction = {
  id: number;
  amount_cents: number;
  entry_type: "credit" | "debit";
  description: string;
  counterparty_name: string | null;
  counterparty_type: "individual" | "business" | null;
  counterparty_sector: string | null;
  created_at: string;
  currency: string;
};

export type InsightRange = 7 | 14 | 30;

export type Insights = {
  range: string;
  dates: string[];
  income: number[];
  expenses: number[];
};

export function login(email: string, password: string) {
  return publicFetch<LoginResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function getBalance() {
  return authFetch<Balance>("/api/v1/accounts/balance");
}

/** month as YYYY-MM; the backend defaults to the current month. */
export function getTransactions(month?: string) {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  return authFetch<Transaction[]>(`/api/v1/accounts/transactions${qs}`);
}

export function getInsights(range: InsightRange) {
  return authFetch<Insights>(`/api/v1/accounts/insights?range=${range}`);
}


export type RegisterPayload = {
  email: string;
  password: string;
  password_confirmation: string;
  full_name: string;
  user_type: "individual" | "business";
  business_name?: string;
  business_sector?: string;
  document_number?: string;
  phone_number?: string;
  address_zip_code: string;
  address_street: string;
  address_number: string;
  address_complement?: string;
  address_neighborhood: string;
  address_city: string;
  address_state: string;
};

export function register(payload: RegisterPayload) {
  return publicFetch<LoginResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createTransfer(input: { destination_account_uuid: string; amount_cents: number; description?: string }) {
  return authFetch<{ message: string; transaction_id: string }>("/api/v1/transfers", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createDeposit(amount_cents: number) {
  return authFetch<{ payment_intent_id: string; client_secret: string }>("/api/v1/deposits", {
    method: "POST",
    body: JSON.stringify({ amount_cents }),
  });
}

// ---- Payment gateway: payer side -------------------------------------------

export type PaymentRequestStatus = "pending" | "paid" | "canceled" | "expired";

export type MerchantSummary = { name: string; sector: string | null; account_uuid: string };

export type PaymentPreview = {
  code: string;
  livemode: boolean;
  status: PaymentRequestStatus;
  amount_cents: number;
  currency: string;
  description: string;
  expires_at: string;
  paid_at: string | null;
  merchant: MerchantSummary;
  /** The hosted checkout also offers the Kinko credit card. */
  card_accepted: boolean;
  credit_terms: CreditTerms;
  payer: {
    account_uuid: string;
    balance_cents: number;
    /** Balance plus overdraft. */
    available_cents: number;
    account_blocked: boolean;
    /** How much of the overdraft this payment would use (0: none). */
    overdraft_used_cents: number;
    sufficient_funds: boolean;
    is_merchant: boolean;
    already_paid_by_you: boolean;
  };
};

export type PaymentResult = {
  status: "paid";
  transaction_id: string;
  amount_cents: number;
  currency: string;
  paid_at: string;
  merchant: MerchantSummary;
  /** Hosted checkout: the merchant's success_url with ?payment_request=<id>, or null. */
  success_redirect_url: string | null;
};

export function getPaymentPreview(code: string) {
  return authFetch<PaymentPreview>(`/api/v1/payment_requests/${encodeURIComponent(code)}`);
}

export function payPaymentRequest(code: string) {
  return authFetch<PaymentResult>(`/api/v1/payment_requests/${encodeURIComponent(code)}/pay`, { method: "POST" });
}

// ---- Payment gateway: hosted checkout (public) -------------------------------

export type PaymentMethod = "balance" | "credit_card";

export type Checkout = {
  object: "checkout";
  code: string;
  livemode: boolean;
  status: PaymentRequestStatus;
  amount_cents: number;
  currency: string;
  description: string;
  expires_at: string;
  paid_at: string | null;
  payment_method: PaymentMethod | null;
  installments: number | null;
  /** Empty when the store doesn't accept the Kinko credit card. */
  card_options: InstallmentPlan[];
  merchant: { name: string; sector: string | null };
  success_redirect_url: string | null;
  cancel_redirect_url: string | null;
};

/** Public: the payment code is the credential. */
export function getCheckout(code: string) {
  return publicFetch<Checkout>(`/api/v1/checkout/${encodeURIComponent(code)}`);
}

/** Test mode charges only: pays them without a Kinko account. */
export function simulateCheckout(code: string, installments?: number) {
  return publicFetch<Checkout>(`/api/v1/checkout/${encodeURIComponent(code)}/simulate`, {
    method: "POST",
    body: JSON.stringify(installments ? { installments } : {}),
  });
}

// ---- Payment gateway: merchant side ----------------------------------------

/** Live or test data in the merchant dashboard (?mode=test on the API). */
export type Mode = "live" | "test";

function withMode(path: string, mode: Mode) {
  if (mode === "live") return path;
  return `${path}${path.includes("?") ? "&" : "?"}mode=test`;
}

export type Refund = {
  id: string;
  object: "refund";
  livemode: boolean;
  amount_cents: number;
  currency: string;
  reason: string | null;
  status: "succeeded";
  created_at: string;
};

export type Charge = {
  id: string;
  object: "payment_request";
  livemode: boolean;
  code: string;
  status: PaymentRequestStatus;
  amount_cents: number;
  fee_cents: number;
  amount_refunded_cents: number;
  refunded: boolean;
  currency: string;
  description: string;
  external_reference: string | null;
  metadata: Record<string, string>;
  checkout_url: string;
  success_url: string | null;
  cancel_url: string | null;
  expires_at: string;
  paid_at: string | null;
  canceled_at: string | null;
  max_installments: number;
  interest_free_installments: boolean;
  payment_method: PaymentMethod | null;
  installments: number | null;
  payer: { account_uuid: string; name: string } | null;
  refunds: Refund[];
  created_at: string;
  updated_at: string;
};

export type ApiKey = {
  id: number;
  name: string;
  livemode: boolean;
  masked_key: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
};

export type WebhookEndpoint = {
  url: string;
  active: boolean;
  masked_signing_secret: string;
  /** Only in the responses that create the endpoint or rotate its secret. */
  signing_secret?: string;
  updated_at: string;
};

export type WebhookDeliveryRow = {
  id: string;
  event_id: string;
  event_type: string;
  livemode: boolean;
  status: "pending" | "succeeded" | "failed";
  attempts: number;
  last_response_code: number | null;
  last_error: string | null;
  created_at: string;
  delivered_at: string | null;
  /** Exactly the JSON body Kinko POSTed to the webhook URL. */
  payload: Record<string, unknown>;
};

export function listCharges(mode: Mode = "live", status?: PaymentRequestStatus) {
  const qs = status ? `?status=${status}` : "";
  return authFetch<{ data: Charge[]; limit: number; offset: number }>(withMode(`/api/v1/merchant/payment_requests${qs}`, mode));
}

export function createCharge(
  input: {
    amount_cents: number;
    description: string;
    external_reference?: string;
    expires_in?: number;
    /** Omitted: the store's card settings. */
    max_installments?: number;
    interest_free_installments?: boolean;
  },
  mode: Mode = "live",
) {
  return authFetch<Charge>(withMode("/api/v1/merchant/payment_requests", mode), {
    method: "POST",
    body: JSON.stringify(input),
    // A double submit of the same form returns the same charge.
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
}

export function cancelCharge(id: string, mode: Mode = "live") {
  return authFetch<Charge>(withMode(`/api/v1/merchant/payment_requests/${encodeURIComponent(id)}/cancel`, mode), { method: "POST" });
}

export function simulateChargePayment(id: string) {
  return authFetch<Charge>(withMode(`/api/v1/merchant/payment_requests/${encodeURIComponent(id)}/simulate_payment`, "test"), {
    method: "POST",
  });
}

/** No amount: refunds everything not refunded yet. */
export function refundCharge(id: string, mode: Mode, input: { amount_cents?: number; reason?: string }, idempotencyKey: string) {
  return authFetch<Refund>(withMode(`/api/v1/merchant/payment_requests/${encodeURIComponent(id)}/refunds`, mode), {
    method: "POST",
    body: JSON.stringify(input),
    headers: { "Idempotency-Key": idempotencyKey },
  });
}

export function redeliverWebhook(deliveryId: string) {
  return authFetch<WebhookDeliveryRow>(`/api/v1/merchant/webhook_deliveries/${encodeURIComponent(deliveryId)}/redeliver`, {
    method: "POST",
  });
}

export type CardSettings = { max_installments: number; interest_free_installments: boolean; fee_bps: number };

export function getCardSettings() {
  return authFetch<CardSettings>("/api/v1/merchant/card_settings");
}

export function saveCardSettings(input: { max_installments: number; interest_free_installments: boolean }) {
  return authFetch<CardSettings>("/api/v1/merchant/card_settings", { method: "PATCH", body: JSON.stringify(input) });
}

export function listApiKeys() {
  return authFetch<ApiKey[]>("/api/v1/merchant/api_keys");
}

export function createApiKey(name: string, livemode = true) {
  return authFetch<ApiKey & { secret: string }>("/api/v1/merchant/api_keys", {
    method: "POST",
    body: JSON.stringify({ name, livemode }),
  });
}

export function revokeApiKey(id: number) {
  return authFetch<ApiKey>(`/api/v1/merchant/api_keys/${id}`, { method: "DELETE" });
}

export function getWebhookEndpoint() {
  return authFetch<{ endpoint: WebhookEndpoint | null; deliveries: WebhookDeliveryRow[] }>("/api/v1/merchant/webhook_endpoint");
}

export function saveWebhookEndpoint(url: string) {
  return authFetch<{ endpoint: WebhookEndpoint }>("/api/v1/merchant/webhook_endpoint", {
    method: "PUT",
    body: JSON.stringify({ url }),
  });
}

export function rotateWebhookSecret() {
  return authFetch<{ endpoint: WebhookEndpoint }>("/api/v1/merchant/webhook_endpoint/rotate_secret", { method: "POST" });
}
