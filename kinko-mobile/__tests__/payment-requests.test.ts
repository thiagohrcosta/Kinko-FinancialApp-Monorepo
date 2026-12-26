import AsyncStorage from '@react-native-async-storage/async-storage';

import { getPaymentPreview, overdraftNotice, payPaymentRequest, paymentBlocker } from '@/services/payment-requests';
import { CODE, preview, RESULT } from './support/fixtures';
import { calls, failure, offline, rails } from './support/rails';

const SHOW = `GET /payment_requests/${CODE}`;
const PAY = `POST /payment_requests/${CODE}/pay`;

describe('getPaymentPreview', () => {
  it('sends the JWT and returns the preview', async () => {
    rails({ [SHOW]: preview() });
    await expect(getPaymentPreview(CODE)).resolves.toMatchObject({ code: CODE, amount_cents: 4990 });
    expect(calls[0].token).toBe('Bearer jwt-123');
  });

  it('maps backend errors to payer-friendly messages', async () => {
    rails({ [SHOW]: failure(404, 'resource_missing') });
    await expect(getPaymentPreview(CODE)).rejects.toMatchObject({ message: "We couldn't find a charge for this code.", status: 404 });
  });

  it('reports a network failure', async () => {
    rails({ [SHOW]: offline() });
    await expect(getPaymentPreview(CODE)).rejects.toThrow('Could not reach the server. Check your connection.');
  });

  it('fails without calling the API when there is no session', async () => {
    await AsyncStorage.removeItem('authToken');
    await expect(getPaymentPreview(CODE)).rejects.toThrow('Your session has expired');
    expect(calls).toEqual([]);
  });
});

describe('payPaymentRequest', () => {
  it('POSTs to /pay and returns the result', async () => {
    rails({ [PAY]: RESULT });
    await expect(payPaymentRequest(CODE)).resolves.toEqual(RESULT);
  });

  it.each([
    [422, 'insufficient_funds', "You don't have enough balance or overdraft limit to pay this charge."],
    [409, 'already_paid', 'This charge has already been paid.'],
    [422, 'expired', 'This charge has expired. Ask the merchant for a new code.'],
    [422, 'canceled', 'The merchant canceled this charge.'],
    [422, 'own_payment_request', "You can't pay your own charge."],
    [422, 'test_mode_charge', "This is a test charge: it can't be paid with real balance."],
    [500, 'internal_error', "We couldn't complete the payment. Please try again."],
  ])('maps %i %s', async (status, backend, shown) => {
    rails({ [PAY]: failure(status, backend) });
    await expect(payPaymentRequest(CODE)).rejects.toThrow(shown);
  });
});

describe('paymentBlocker', () => {
  it('allows a pending charge with enough balance', () => {
    expect(paymentBlocker(preview())).toBeNull();
  });

  it.each([
    [preview({ livemode: false }), "This is a test charge: it can't be paid with real balance."],
    [preview({}, { already_paid_by_you: true }), 'You already paid this charge.'],
    [preview({ status: 'canceled' }), 'The merchant canceled this charge.'],
    [preview({}, { account_blocked: true }), 'Your account is blocked because of an overdue debt. Pay the debt to use it again.'],
    [preview({ status: 'paid' }), 'This charge has already been paid.'],
    [preview({ status: 'canceled' }), 'The merchant canceled this charge.'],
    [preview({ status: 'expired' }), 'This charge has expired. Ask the merchant for a new code.'],
    [preview({}, { is_merchant: true }), 'This is your own charge.'],
    [preview({}, { sufficient_funds: false }), "You don't have enough balance or overdraft limit to pay this charge."],
  ])('blocks %#', (p, reason) => {
    expect(paymentBlocker(p)).toBe(reason);
  });
});

describe('overdraftNotice', () => {
  it('says nothing when the balance is enough or the terms are unknown', () => {
    expect(overdraftNotice(preview())).toBeNull();
    expect(overdraftNotice(preview({}, { overdraft_used_cents: 100 }))).toBeNull();
  });
});
