import { act, fireEvent, render, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/(tabs)/index';
import TransactionsScreen from '@/app/(tabs)/transactions';
import { changeApp, comeBack, router, watchApp } from './support/focus';
import { offline, rails } from './support/rails';

const mockAuth = { token: 'jwt-123', user: { full_name: 'Ana' } as { full_name: string } | null, logout: jest.fn() };
let mockUpdate = () => {};
jest.mock('@/context/auth-context', () => ({ useAuth: () => mockAuth }));
jest.mock('@/hooks/use-live-updates', () => ({ useLiveUpdates: (_: string, update: () => void) => (mockUpdate = update) }));
jest.mock('@/components/dashboards/insight-chart', () => () => null);

const BALANCE = 'GET /accounts/balance';
const balance = (cents: number) => ({ balance_cents: cents, income: 10.1, expenses: 0 });

describe('Home', () => {
  it('shows the balance, and the new one after paying in another tab or a live update', async () => {
    rails({ [BALANCE]: balance(100_00) });
    render(<HomeScreen />);
    expect(await screen.findByText('$100.00')).toBeTruthy();
    expect(screen.getByText('Welcome back, Ana')).toBeTruthy();
    expect(screen.getByText('$10.10')).toBeTruthy();

    rails({ [BALANCE]: balance(50_00) });
    await comeBack();
    expect(screen.getByText('$50.00')).toBeTruthy();
    rails({ [BALANCE]: balance(75_00) });
    await act(async () => mockUpdate());
    expect(screen.getByText('$75.00')).toBeTruthy();

    rails({ [BALANCE]: offline() });
    await comeBack();
    expect(screen.getByText('$75.00')).toBeTruthy();
    expect(screen.getByRole('alert')).toHaveTextContent(/Could not reach the server/);
    fireEvent.press(screen.getByText('View Financial Statement'));
    expect(router.push).toHaveBeenCalledWith('/(tabs)/transactions');
  });

  it('says when it could not load, and tries again', async () => {
    mockAuth.user = null;
    rails({ [BALANCE]: offline() });
    render(<HomeScreen />);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
    expect(await screen.findByRole('alert')).toBeTruthy();
    rails({ [BALANCE]: balance(1_00) });
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('$1.00')).toBeTruthy();
    expect(screen.getByText('Welcome back')).toBeTruthy();
  });
});

describe('Statement', () => {
  const line = { counterparty_name: null, counterparty_type: null, currency: 'USD' };
  const credit = { ...line, id: 1, amount_cents: 500, entry_type: 'credit', description: 'Deposit', created_at: '2026-11-08T01:40:00Z' };
  const debit = { ...line, id: 2, amount_cents: 300, entry_type: 'debit', description: 'Coffee', created_at: '2026-11-08T00:40:00Z' };

  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-11-08T03:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  it('groups by UTC day, filters, and refreshes', async () => {
    rails({ 'GET /accounts/transactions?month=2026-11': [credit, debit] });
    render(<TransactionsScreen />);
    expect(await screen.findByText('Today')).toBeTruthy();
    expect(screen.getByText('+$5.00')).toBeTruthy();
    expect(screen.getByText('1:40 AM UTC')).toBeTruthy();
    fireEvent.press(screen.getByText('Income'));
    expect(screen.queryByText('Coffee')).toBeNull();
    fireEvent.press(screen.getByText('Expenses'));
    expect(screen.getByText('-$3.00')).toBeTruthy();
    rails({ 'GET /accounts/transactions?month=2026-11': offline() });
    await comeBack();
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Coffee')).toBeTruthy();
  });

  it('follows the calendar when the app stays open across the end of a month', async () => {
    watchApp();
    rails({ 'GET /accounts/transactions?month=2026-11': [debit], 'GET /accounts/transactions?month=2026-12': [{ ...debit, description: 'Rent', created_at: '2026-12-01T09:00:00Z' }] });
    render(<TransactionsScreen />);
    expect(await screen.findByText('Coffee')).toBeTruthy();
    jest.setSystemTime(new Date('2026-12-01T10:00:00Z'));
    await changeApp('background');
    expect(screen.getByText('November 2026')).toBeTruthy();
    await changeApp('active');
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(await screen.findByText('Rent')).toBeTruthy();
    expect(screen.getByLabelText('Next month')).toBeDisabled();

    // A month the person chose stays, whatever the calendar does.
    rails({ 'GET /accounts/transactions?month=2026-10': [] });
    fireEvent.press(screen.getByLabelText('Previous month'));
    fireEvent.press(screen.getByLabelText('Previous month'));
    await changeApp('active');
    expect(screen.getByText('October 2026')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Next month'));
    expect(screen.getByText('November 2026')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Next month'));
    expect(await screen.findByText('Rent')).toBeTruthy();
    expect(screen.getByLabelText('Next month')).toBeDisabled();
  });

  it('never shows one month under the name of another', async () => {
    let late = (_: unknown) => {};
    rails({ 'GET /accounts/transactions?month=2026-11': () => new Promise((resolve) => (late = resolve)), 'GET /accounts/transactions?month=2026-10': [] });
    render(<TransactionsScreen />);
    await act(() => jest.advanceTimersByTimeAsync(10));
    fireEvent.press(screen.getByLabelText('Previous month'));
    expect(await screen.findByText('No transactions this month')).toBeTruthy();
    expect(screen.getByText('October 2026')).toBeTruthy();
    await act(async () => late([credit]));
    expect(screen.queryByText('Deposit')).toBeNull();

    rails({ 'GET /accounts/transactions?month=2026-11': offline() });
    fireEvent.press(screen.getByLabelText('Next month'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Next month')).toBeDisabled();
  });
});
