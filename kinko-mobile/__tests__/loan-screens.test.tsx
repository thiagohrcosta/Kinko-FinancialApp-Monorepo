import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import LoansScreen from '@/app/(tabs)/loans';
import LoanScreen from '@/app/loans/[id]';
import { Row } from '@/components/ui/form';
import { comeBack, router } from './support/focus';
import { installment, loan, terms } from './support/loans';
import { failure, offline, rails, sent } from './support/rails';

jest.mock('@/context/auth-context', () => ({ useAuth: () => ({ logout: jest.fn() }) }));

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const show = async (over = {}) => {
  rails({ 'GET /loans/l1': loan(over) });
  render(<LoanScreen />);
  await screen.findByText('Costs');
};
const list = (...data: unknown[]) => ({ 'GET /loans': { terms, balance_cents: 0, data } });

it('a long label never squeezes the amount next to it', () => {
  render(<Row label="Pays first what is overdue or below zero" value="$1,150.00" />);
  expect(screen.getByText(/Pays first/)).toHaveStyle({ flex: 1 });
  expect(screen.getByText('$1,150.00')).toHaveStyle({ flex: 1 });
});

describe('Loans', () => {
  it('lists the loans in the words of the web, and opens one', async () => {
    rails(list(loan(), loan({ id: 'b', status: 'refused', purpose: 'Van' }), loan({ id: 'c', status: 'declined', purpose: 'Boat', reason: 'Short history' })));
    render(<LoansScreen />);
    expect(await screen.findByText('Your answer needed')).toBeTruthy();
    expect(screen.getByText('You said no')).toBeTruthy();
    expect(screen.getByText(/Short history/)).toBeTruthy();
    expect(screen.queryByText('Ask for a loan')).toBeNull();
    press('Trip, Your answer needed');
    expect(router.push).toHaveBeenCalledWith({ pathname: '/loans/[id]', params: { id: 'l1' } });
    rails({ 'GET /loans': offline() });
    await comeBack();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('You said no')).toBeTruthy();
  });

  it.each(['requested', 'pending_approval'] as const)('does not ask twice while one is %s', async (status) => {
    rails(list(loan({ status })));
    render(<LoansScreen />);
    expect(await screen.findByText('In review')).toBeTruthy();
    expect(screen.queryByText('Ask for a loan')).toBeNull();
  });

  it('asks for a loan within the limits of the product', async () => {
    rails(list());
    render(<LoansScreen />);
    expect(await screen.findByText('You have no loans.')).toBeTruthy();
    fireEvent.press(screen.getByRole('radio', { name: 'Financing' }));
    const error = async (text: RegExp) => {
      press('Ask for this loan');
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(text));
    };
    const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);
    await error(/from \$1,000\.00 to \$100,000\.00/);
    type('Amount', '999');
    await error(/from \$1,000\.00/);
    type('Amount', '100,001');
    await error(/from \$1,000\.00/);
    type('Amount', '2,500.00');
    await error(/from 6 to 60 months/);
    type('Months', '61');
    await error(/from 6 to 60 months/);
    type('Months', '12');
    await error(/what the loan pays for/);
    type('What it pays for', ' Van ');
    rails({ 'POST /loans': failure(409, 'loan_proposal_exists') });
    await error(/already have a loan request/);
    rails({ 'POST /loans': loan({ status: 'requested' }), 'GET /loans': offline() });
    press('Ask for this loan');
    expect(await screen.findByText("Request sent. We'll answer here.")).toBeTruthy();

    rails({ 'POST /loans': loan({ status: 'requested' }), ...list(loan({ status: 'requested' })) });
    press('Ask for this loan');
    expect(await screen.findByText('In review')).toBeTruthy();
    expect(sent('POST /loans').at(-1)).toEqual({ kind: 'financing', amount_cents: 2_500_00, months: 12, purpose: 'Van' });
  });

  it('survives a product the API stops offering', async () => {
    rails(list());
    render(<LoansScreen />);
    await screen.findByText(/Months \(1 to 24\)/);
    rails({ 'GET /loans': { terms: { ...terms, products: [terms.products[1]] }, data: [] } });
    await comeBack();
    expect(screen.getByText(/Months \(6 to 60\)/)).toBeTruthy();
  });

  it('says when it could not load', async () => {
    rails({ 'GET /loans': offline() });
    render(<LoansScreen />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Loan', () => {
  it('shows every cost before accepting, and accepts only after reading', async () => {
    const part = { number: 1, due_on: '2026-02-01', interest_cents: 4_00, amount_cents: 42_24 };
    await show({ schedule: [part], settles_first_cents: 150_00 });
    for (const text of ['$150.00', '$250.00', '10 x $42.24', '1% a month · $22.33', '$422.33', '2% once, plus 1% a month by the day', '1. Feb 1, 2026', 'Installments, if you accept today']) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('This offer is valid until Jan 17, 2026, 11:30 PM UTC.')).toBeTruthy();

    expect(screen.getByRole('button', { name: /Accept this loan/ })).toBeDisabled();
    fireEvent.press(screen.getByRole('checkbox', { name: /I read the installments/ }));
    fireEvent.press(screen.getByRole('checkbox', { name: /Debit each installment/ }));
    press('Accept this loan: $400.00');
    expect(screen.getByRole('alert')).toHaveTextContent('Accept this loan of $400.00?');
    press('Go back');
    expect(sent('POST /loans/l1/acceptance')).toEqual([]);

    rails({ 'POST /loans/l1/acceptance': loan({ status: 'active' }), 'GET /loans/l1': loan({ status: 'active', installments: [installment(1)] }) });
    press('Accept this loan: $400.00');
    press('Yes, accept');
    expect(await screen.findByText('Loan paid out: $400.00. Anything overdue or below zero was paid from it first.')).toBeTruthy();
    expect(sent('POST /loans/l1/acceptance')).toEqual([{ autopay: false }]);
    expect(await screen.findByText('Pay')).toBeTruthy();
  });

  it('refuses an offer, or cancels a request', async () => {
    await show({ status: 'requested' });
    rails({ 'POST /loans/l1/refusal': loan({ status: 'refused' }), 'GET /loans/l1': loan({ status: 'refused' }) });
    press('Cancel my request');
    press("Yes, I'm sure");
    expect(await screen.findByText('You said no. Nothing was charged.')).toBeTruthy();
  });

  it('says why Kinko declined', async () => {
    await show({ status: 'declined', reason: 'Short history', settles_first_cents: null });
    expect(screen.getByText('Short history')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  const active = { status: 'active' as const, outstanding_cents: 380_00, payoff_cents: 384_00 };

  it('pays the amount on the screen once, however fast the taps', async () => {
    await show({ ...active, installments: [installment(1, { status: 'paid', paid_cents: 42_24 }), installment(2, { status: 'overdue', late_charges_cents: 1_00 }), installment(3)] });
    expect(screen.getByText('$1.00 late charges')).toBeTruthy();
    rails({ 'POST /loans/l1/installments/2/payment': loan(active), 'GET /loans/l1': loan({ ...active, installments: [installment(1, { status: 'paid' }), installment(2, { status: 'paid' }), installment(3)] }) });
    press('Pay installment 2: $43.24');
    const yes = screen.getByRole('button', { name: 'Yes, pay $43.24' });
    fireEvent.press(yes);
    expect(screen.getByRole('button', { name: 'Pay installment 2: $43.24' })).toBeDisabled();
    expect(await screen.findByText('Installment 2 is paid: $43.24.')).toBeTruthy();
    expect(sent('POST /loans/l1/installments/2/payment')).toEqual([{ expected_cents: 43_24 }]);
    expect(await screen.findByText('Pay installment 3: $42.24')).toBeTruthy();
    expect(screen.queryByText(/Pay everything/)).toBeNull();
  });

  it('shows the new amount when it changed, and warns when the answer was lost', async () => {
    const installments = [installment(1), installment(2)];
    await show({ ...active, installments });
    rails({ 'POST /loans/l1/payoff': failure(409, 'loan_amount_changed'), 'GET /loans/l1': loan({ ...active, installments, payoff_cents: 385_00 }) });
    press('Pay everything: $384.00');
    press('Yes, pay $384.00');
    expect(await screen.findByText(/amount changed since/)).toBeTruthy();
    expect(await screen.findByText('Pay everything: $385.00')).toBeTruthy();

    rails({ 'POST /loans/l1/payoff': offline(), 'GET /loans/l1': offline() });
    press('Pay everything: $385.00');
    press('Yes, pay $385.00');
    expect(await screen.findByText(/Check your loan before trying again/)).toBeTruthy();
    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();

    rails({ 'POST /loans/l1/payoff': loan({ status: 'paid' }), 'GET /loans/l1': loan({ status: 'paid', installments: [] }) });
    press('Pay everything: $385.00');
    press('Yes, pay $385.00');
    expect(await screen.findByText('Your loan is paid off.')).toBeTruthy();
    expect(sent('POST /loans/l1/payoff').at(-1)).toEqual({ expected_cents: 385_00 });
  });

  it('turns the automatic debit on and off', async () => {
    await show({ ...active, installments: [installment(1)] });
    rails({ 'PATCH /loans/l1': loan({ autopay: true }), 'GET /loans/l1': loan({ ...active, autopay: true, installments: [installment(1)] }) });
    press('Turn automatic debit on');
    expect(await screen.findByText('Automatic debit is on.')).toBeTruthy();
    rails({ 'PATCH /loans/l1': loan({ autopay: false }) });
    fireEvent.press(await screen.findByRole('button', { name: 'Turn automatic debit off' }));
    expect(await screen.findByText('Automatic debit is off.')).toBeTruthy();
    expect(sent('PATCH /loans/l1')).toEqual([{ autopay: true }, { autopay: false }]);
  });

  it("does not show someone else's loan", async () => {
    rails({ 'GET /loans/l1': failure(404, 'resource_missing') });
    render(<LoanScreen />);
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't find this loan.");
  });
});
