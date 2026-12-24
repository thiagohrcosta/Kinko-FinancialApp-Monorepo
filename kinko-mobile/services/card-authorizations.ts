import AsyncStorage from '@react-native-async-storage/async-storage';
import axios, { isAxiosError } from 'axios';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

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

async function config() {
  const token = await AsyncStorage.getItem('authToken');
  return { headers: { Authorization: `Bearer ${token}` }, timeout: 10000 };
}

/** hasCard false: nothing can arrive, so the app stops asking. */
export async function getPendingAuthorization(): Promise<{ hasCard: boolean; authorization: CardAuthorization | null }> {
  const { data } = await axios.get<{ has_card: boolean; data: CardAuthorization[] }>(
    `${API_BASE_URL}/api/v1/card_authorizations`,
    await config()
  );
  return { hasCard: data.has_card, authorization: data.data[0] ?? null };
}

/** Throws an Error with a message for the customer. */
export async function decideAuthorization(id: string, decision: 'approve' | 'deny'): Promise<void> {
  try {
    await axios.post(`${API_BASE_URL}/api/v1/card_authorizations/${encodeURIComponent(id)}/${decision}`, null, await config());
  } catch (error) {
    const code = isAxiosError(error) ? error.response?.data?.error?.code : undefined;
    throw new Error((typeof code === 'string' && MESSAGES[code]) || "We couldn't record your answer. Please try again.");
  }
}
