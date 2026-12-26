import { get } from './api';

export type Transaction = {
  id: number;
  amount_cents: number;
  entry_type: 'credit' | 'debit';
  description: string;
  counterparty_name?: string | null;
  counterparty_type?: 'individual' | 'business' | null;
  counterparty_sector?: string | null;
  created_at: string;
  currency: string;
};

/** month: "2026-11", in UTC like the web's statement. */
export const getTransactions = (month: string) =>
  get<Transaction[]>('/accounts/transactions', { params: { month }, fallback: "We couldn't load your statement." });
