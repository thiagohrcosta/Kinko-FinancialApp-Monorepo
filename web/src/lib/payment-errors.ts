// Payment gateway error code (error.code from the backend) → message shown to the payer.
// Codes are stable; the backend's English messages are not matched on.
export const PAYER_ERRORS: Record<string, string> = {
  insufficient_funds: "You don't have enough balance or overdraft limit to pay this.",
  already_paid: "This charge has already been paid.",
  expired: "This charge has expired. Ask the merchant for a new code.",
  canceled: "The merchant canceled this charge.",
  own_payment_request: "You can't pay your own charge.",
  invalid_payment_code: "This payment code is not valid.",
  resource_missing: "We couldn't find a charge for this code.",
  test_mode_charge: "This is a test charge: it can't be paid with real balance.",
  live_mode_charge: "Only test charges can be simulated.",
  account_blocked: "This account is blocked because of an overdue debt. Pay the debt to use it again.",
  // Kinko credit card
  account_not_found: "We couldn't find this account number. Check it in your Kinko app.",
  no_credit_card: "This account doesn't have a Kinko credit card.",
  card_unavailable: "This Kinko credit card can't be used right now. Open your Kinko app to see why.",
  card_not_accepted: "This store doesn't accept the Kinko credit card for this payment.",
  invalid_installments: "This number of installments is not available for this payment.",
  credit_limit_exceeded: "This purchase is larger than your available card limit.",
  authorization_not_pending: "This authorization is no longer waiting for an answer.",
  authorization_expired: "The code expired. Start the card payment again to get a new one.",
  invalid_authorization_code: "That code is not correct. Check it in your Kinko app.",
  too_many_attempts: "Too many attempts. Wait a few minutes and start again.",
  nothing_to_pay: "This invoice has nothing left to pay.",
  payment_exceeds_invoice: "That is more than what is left to pay on this invoice.",
};

export function payerErrorMessage(code: string | undefined, fallback: string): string {
  return (code && PAYER_ERRORS[code]) || fallback;
}
