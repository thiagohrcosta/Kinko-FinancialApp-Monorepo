import { get } from './api';

// The same endpoint the web dashboard uses. income/expenses cover the last 30 days, in dollars.
export type UserBalance = { balance_cents: number; income: number; expenses: number };

export const getUserBalance = () => get<UserBalance>('/accounts/balance', { fallback: "We couldn't load your balance." });
