import { get, post } from './api';

/** A purchase with the Kinko credit card, waiting for its owner. */
export type CardAuthorization = {
  id: string;
  /** Only while the checkout page is waiting for it; null once the purchase waits for yes or no. */
  code: string | null;
  merchant_name: string;
  description: string;
  currency: string;
  amount_cents: number;
  available_cents: number;
  within_limit: boolean;
  plan: {
    installments: number;
    first_installment_cents: number;
    installment_cents: number;
    total_cents: number;
    interest_cents: number;
  };
  terms: { monthly_rate_bps: number; late_fee_bps: number; block_after_days: number };
};

const MESSAGES: Record<string, string> = {
  authorization_expired: 'Time ran out. Start the payment again on the store page.',
  authorization_not_pending: 'This purchase is no longer waiting for an answer.',
  credit_limit_exceeded: 'This purchase is larger than your available card limit.',
  card_unavailable: "Your card can't be used right now.",
  account_blocked: 'Your account is blocked because of an overdue debt.',
  already_paid: 'This charge has already been paid.',
  expired: 'This charge has expired.',
  canceled: 'The merchant canceled this charge.',
};

/** hasCard false: nothing can arrive for now, so the app asks less often. */
export async function getPendingAuthorization(): Promise<{ hasCard: boolean; authorization: CardAuthorization | null }> {
  const { has_card: hasCard, data } = await get<{ has_card: boolean; data: CardAuthorization[] }>('/card_authorizations', { fallback: "We couldn't check your card purchases." });
  return { hasCard, authorization: data[0] ?? null };
}

/** Throws an Error with a message for the customer. */
export async function decideAuthorization(id: string, decision: 'approve' | 'deny'): Promise<void> {
  const failed = "We couldn't record your answer. Please try again.";
  await post(`/card_authorizations/${encodeURIComponent(id)}/${decision}`, null, { messages: MESSAGES, fallback: failed, offline: failed });
}
