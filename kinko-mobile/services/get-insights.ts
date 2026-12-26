import { get } from './api';

export type InsightRange = '7D' | '14D' | '30D';

/** One value per UTC day, in dollars: for drawing, never for accounting. */
export type InsightsResponse = { dates: string[]; income: number[]; expenses: number[] };

export const getInsights = (range: InsightRange) =>
  get<InsightsResponse>('/accounts/insights', { params: { range: range.replace('D', '') }, fallback: "We couldn't load this chart." });
