// Payment gateway error code (error.code from the backend) → message shown to the payer.
// Codes are stable; the backend's English messages are not matched on.
export const PAYER_ERRORS: Record<string, string> = {
  insufficient_funds: "You don't have enough balance to pay this charge.",
  already_paid: "This charge has already been paid.",
  expired: "This charge has expired. Ask the merchant for a new code.",
  canceled: "The merchant canceled this charge.",
  own_payment_request: "You can't pay your own charge.",
  invalid_payment_code: "This payment code is not valid.",
  resource_missing: "We couldn't find a charge for this code.",
  test_mode_charge: "This is a test charge: it can't be paid with real balance.",
  live_mode_charge: "Only test charges can be simulated.",
};

export function payerErrorMessage(code: string | undefined, fallback: string): string {
  return (code && PAYER_ERRORS[code]) || fallback;
}
