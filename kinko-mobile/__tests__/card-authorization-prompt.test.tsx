import { fireEvent, render, screen } from '@testing-library/react-native';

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

it('shows nothing to a customer without a card', async () => {
  mockedPending.mockResolvedValue({ hasCard: false, authorization: null });
  const view = render(<CardAuthorizationPrompt />);
  await Promise.resolve();
  expect(view.toJSON()).toBeNull();
});
