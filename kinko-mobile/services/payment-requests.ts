import AsyncStorage from '@react-native-async-storage/async-storage';
import axios, { isAxiosError } from 'axios';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

export type PaymentRequestStatus = 'pending' | 'paid' | 'canceled' | 'expired';

export type MerchantSummary = { name: string; sector: string | null; account_uuid: string };

export type PaymentPreview = {
  code: string;
  /** false for a merchant's test charge, which can't be paid with real balance. */
  livemode: boolean;
  status: PaymentRequestStatus;
  amount_cents: number;
  currency: string;
  description: string;
  expires_at: string;
  paid_at: string | null;
  merchant: MerchantSummary;
  payer: {
    account_uuid: string;
    balance_cents: number;
    sufficient_funds: boolean;
    is_merchant: boolean;
    already_paid_by_you: boolean;
    account_blocked?: boolean;
    /** How much of the overdraft this payment would use (0: none). */
    overdraft_used_cents?: number;
  };
  credit_terms?: { monthly_rate_bps: number; overdraft_free_days: number; block_after_days: number };
};

export type PaymentResult = {
  status: 'paid';
  transaction_id: string;
  amount_cents: number;
  currency: string;
  paid_at: string;
  merchant: MerchantSummary;
  success_redirect_url?: string | null;
};

// Backend error code ({ error: { code, message } }) → message shown to the payer.
// Codes are stable; the backend's English messages are not matched on.
const MESSAGES: Record<string, string> = {
  insufficient_funds: "You don't have enough balance or overdraft limit to pay this charge.",
  already_paid: 'This charge has already been paid.',
  expired: 'This charge has expired. Ask the merchant for a new code.',
  canceled: 'The merchant canceled this charge.',
  own_payment_request: "You can't pay your own charge.",
  invalid_payment_code: 'This payment code is not valid.',
  resource_missing: "We couldn't find a charge for this code.",
  account_blocked: 'Your account is blocked because of an overdue debt. Pay the debt to use it again.',
  test_mode_charge: "This is a test charge: it can't be paid with real balance.",
};

export class PaymentError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = 'PaymentError';
  }
}

function toPaymentError(error: unknown, fallback: string): PaymentError {
  if (isAxiosError(error)) {
    if (!error.response) return new PaymentError('Could not reach the server. Check your connection.');
    const code = error.response.data?.error?.code;
    return new PaymentError((typeof code === 'string' && MESSAGES[code]) || fallback, error.response.status);
  }
  return new PaymentError(fallback);
}

async function authHeaders() {
  const token = await AsyncStorage.getItem('authToken');
  if (!token) throw new PaymentError('Your session has expired. Please log in again.', 401);
  return { Authorization: `Bearer ${token}` };
}

export async function getPaymentPreview(code: string): Promise<PaymentPreview> {
  const headers = await authHeaders();
  try {
    const response = await axios.get<PaymentPreview>(
      `${API_BASE_URL}/api/v1/payment_requests/${encodeURIComponent(code)}`,
      { headers, timeout: 10000 }
    );
    return response.data;
  } catch (error) {
    throw toPaymentError(error, "We couldn't load this charge. Please try again.");
  }
}

export async function payPaymentRequest(code: string): Promise<PaymentResult> {
  const headers = await authHeaders();
  try {
    const response = await axios.post<PaymentResult>(
      `${API_BASE_URL}/api/v1/payment_requests/${encodeURIComponent(code)}/pay`,
      null,
      { headers, timeout: 15000 }
    );
    return response.data;
  } catch (error) {
    throw toPaymentError(error, "We couldn't complete the payment. Please try again.");
  }
}

/** Why the payer can't pay this charge, or null when it can be paid. */
export function paymentBlocker(p: PaymentPreview): string | null {
  if (p.livemode === false) return MESSAGES.test_mode_charge;
  if (p.payer.already_paid_by_you) return 'You already paid this charge.';
  if (p.status === 'paid') return 'This charge has already been paid.';
  if (p.status === 'canceled') return 'The merchant canceled this charge.';
  if (p.status === 'expired') return 'This charge has expired. Ask the merchant for a new code.';
  if (p.payer.is_merchant) return 'This is your own charge.';
  if (p.payer.account_blocked) return MESSAGES.account_blocked;
  if (!p.payer.sufficient_funds) return "You don't have enough balance or overdraft limit to pay this charge.";
  return null;
}

/** What paying with the overdraft costs, or null when the balance is enough. Shown before the payer confirms. */
export function overdraftNotice(p: PaymentPreview): string | null {
  const used = p.payer.overdraft_used_cents ?? 0;
  if (used <= 0 || !p.credit_terms) return null;
  const { overdraft_free_days: free, monthly_rate_bps: rate, block_after_days: block } = p.credit_terms;
  return (
    `This payment uses $${(used / 100).toFixed(2)} of your overdraft. No interest for the first ${free} days below zero. ` +
    `From day ${free + 1} it costs ${rate / 100}% a month, charged by the day. After ${block} days your account is blocked until the debt is paid.`
  );
}
