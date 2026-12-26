import { money, percent } from '@/utils/money';
import { get, post } from './api';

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

const path = (code: string) => `/payment_requests/${encodeURIComponent(code)}`;

export const getPaymentPreview = (code: string) =>
  get<PaymentPreview>(path(code), { messages: MESSAGES, fallback: "We couldn't load this charge. Please try again." });

/** A charge is paid at most once, so trying again after a failure is always safe. */
export const payPaymentRequest = (code: string) =>
  post<PaymentResult>(`${path(code)}/pay`, null, { messages: MESSAGES, fallback: "We couldn't complete the payment. Please try again." });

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
    `This payment uses ${money(used, p.currency)} of your overdraft. No interest for the first ${free} days below zero. ` +
    `From day ${free + 1} it costs ${percent(rate)} a month, charged by the day. After ${block} days your account is blocked until the debt is paid.`
  );
}
