import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { CardAuthorizationPrompt } from '@/components/card-authorization-prompt';
import { decideAuthorization, getPendingAuthorization, type CardAuthorization } from '@/services/card-authorizations';

jest.mock('@/services/card-authorizations', () => ({ decideAuthorization: jest.fn(), getPendingAuthorization: jest.fn() }));

const mockedPending = getPendingAuthorization as jest.MockedFunction<typeof getPendingAuthorization>;
const mockedDecide = decideAuthorization as jest.MockedFunction<typeof decideAuthorization>;

function authorization(overrides: Partial<CardAuthorization> = {}): CardAuthorization {
  return {
    id: 'auth-1',
    code: null,
    merchant_name: 'Acme Motors',
    description: 'Order #7',
    currency: 'USD',
    amount_cents: 120000,
    available_cents: 500000,
    within_limit: true,
    plan: { installments: 12, first_installment_cents: 10000, installment_cents: 10000, total_cents: 120000, interest_cents: 0 },
    terms: { monthly_rate_bps: 100, late_fee_bps: 200, block_after_days: 30 },
    ...overrides,
  };
}

beforeEach(() => jest.clearAllMocks());

it('shows the single-use code first, without asking to authorize', async () => {
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization({ code: '123456' }) });
  render(<CardAuthorizationPrompt />);

  expect(await screen.findByTestId('purchase-code')).toHaveTextContent('123 456');
  expect(screen.queryByText('Yes, authorize')).toBeNull();
});

it('states the store, installments and total, and authorizes on yes', async () => {
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization() });
  mockedDecide.mockResolvedValue();
  render(<CardAuthorizationPrompt />);

  expect(await screen.findByText('Payment requested by Acme Motors')).toBeTruthy();
  expect(screen.getByText('Credit card, 12x')).toBeTruthy();
  expect(screen.getByText(/12 x \$100\.00\s+without interest/)).toBeTruthy();
  fireEvent.press(screen.getByText('Yes, authorize'));

  expect(await screen.findByText('Purchase authorized. The store has been told.')).toBeTruthy();
  expect(mockedDecide).toHaveBeenCalledWith('auth-1', 'approve');
});

it('does not let the customer authorize more than the limit', async () => {
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization({ within_limit: false }) });
  render(<CardAuthorizationPrompt />);

  fireEvent.press(await screen.findByText('Yes, authorize'));
  expect(mockedDecide).not.toHaveBeenCalled();
});

it('asks less often without a card, and notices one approved meanwhile', async () => {
  jest.useFakeTimers();
  mockedPending.mockResolvedValue({ hasCard: false, authorization: null });
  const view = render(<CardAuthorizationPrompt />);
  await act(() => jest.advanceTimersByTimeAsync(59_000));
  expect(view.toJSON()).toBeNull();
  expect(mockedPending).toHaveBeenCalledTimes(1);
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization() });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByText('Payment requested by Acme Motors')).toBeTruthy();
  view.unmount();
  jest.useRealTimers();
});

it('keeps asking after a failure, never in the background, and stops when it leaves', async () => {
  jest.useFakeTimers();
  mockedPending.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ hasCard: true, authorization: null });
  const view = render(<CardAuthorizationPrompt />);
  await act(() => jest.advanceTimersByTimeAsync(3_000));
  expect(mockedPending).toHaveBeenCalledTimes(2);

  AppState.currentState = 'background';
  await act(() => jest.advanceTimersByTimeAsync(9_000));
  expect(mockedPending).toHaveBeenCalledTimes(2);

  AppState.currentState = 'active';
  let answer = (_: Awaited<ReturnType<typeof getPendingAuthorization>>) => {};
  let fail = (_: Error) => {};
  mockedPending.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  mockedPending.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await act(() => jest.advanceTimersByTimeAsync(3_000));
  const second = render(<CardAuthorizationPrompt />);
  view.unmount();
  second.unmount();
  answer({ hasCard: true, authorization: authorization() });
  fail(new Error('offline'));
  await jest.advanceTimersByTimeAsync(9_000);
  expect(mockedPending).toHaveBeenCalledTimes(4);
  jest.useRealTimers();
});

it('shows interest and a different first installment, and refuses on no', async () => {
  const plan = { installments: 12, first_installment_cents: 10005, installment_cents: 10000, total_cents: 125005, interest_cents: 5005 };
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization({ plan }) });
  mockedDecide.mockResolvedValue();
  render(<CardAuthorizationPrompt />);
  expect(await screen.findByText(/1 x \$100\.05 \+ 11 x \$100\.00\s+with interest/)).toBeTruthy();
  fireEvent.press(screen.getByText('No'));
  expect(await screen.findByText('Purchase refused. Nothing was charged.')).toBeTruthy();
  mockedPending.mockResolvedValue({ hasCard: true, authorization: null });
  fireEvent.press(screen.getByText('Close'));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('cancels a purchase from the code, and says why an answer was not recorded', async () => {
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization({ code: '123456' }) });
  mockedDecide.mockRejectedValue(new Error('Time ran out.'));
  render(<CardAuthorizationPrompt />);
  fireEvent.press(await screen.findByText("It's not me, cancel"));
  expect(await screen.findByText('Time ran out.')).toBeTruthy();
  expect(mockedDecide).toHaveBeenCalledWith('auth-1', 'deny');
});

it('a check already on its way never brings an answered purchase back', async () => {
  jest.useFakeTimers();
  mockedPending.mockResolvedValue({ hasCard: true, authorization: authorization() });
  mockedDecide.mockResolvedValue();
  render(<CardAuthorizationPrompt />);
  await act(() => jest.advanceTimersByTimeAsync(0));
  let answer = (_: Awaited<ReturnType<typeof getPendingAuthorization>>) => {};
  mockedPending.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  await act(() => jest.advanceTimersByTimeAsync(3_000));
  await act(async () => fireEvent.press(screen.getByText('No')));
  await act(async () => answer({ hasCard: true, authorization: authorization() }));
  fireEvent.press(screen.getByText('Close'));
  expect(screen.queryByText('Payment requested by Acme Motors')).toBeNull();
  jest.useRealTimers();
});
