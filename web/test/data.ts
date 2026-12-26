import type { CustomerLoan, Installment, LoanTerms } from "@/lib/loans";
import type { BankOverview, BlockRequest, ClientProfile, ClientRow, ManagerRow, PortfolioOverview, StaffLoan } from "@/lib/staff";

export const AT = "2026-01-10T23:30:00Z"; // still Jan 10 in UTC, already evening in New York

export const terms: LoanTerms = {
  products: [
    { kind: "personal", monthly_rate_bps: 100, min_months: 1, max_months: 24, min_cents: 100_00, max_cents: 20_000_00 },
    { kind: "financing", monthly_rate_bps: 100, min_months: 6, max_months: 60, min_cents: 1_000_00, max_cents: 100_000_00 },
  ],
  late_fee_bps: 200,
  late_monthly_rate_bps: 100,
  offer_valid_days: 7,
};

const summary = {
  id: "l1", kind: "personal" as const, purpose: "Trip", principal_cents: 400_00, months: 10, monthly_rate_bps: 100, installment_cents: 42_24,
  total_cents: 422_33, interest_cents: 22_33, outstanding_cents: 0, autopay: false, offer_expires_at: null, activated_at: null, paid_at: null, created_at: AT,
};

export const installment = (number: number, over: Partial<Installment> = {}): Installment => ({
  number, due_on: `2026-0${number + 1}-10`, principal_cents: 38_24, interest_cents: 4_00, amount_cents: 42_24, status: "open", late_charges_cents: 0,
  paid_cents: null, paid_at: null, ...over,
});

export const loan = (over: Partial<CustomerLoan> = {}): CustomerLoan => ({
  ...summary, status: "offered", offer_expires_at: "2026-01-17T23:30:00Z", reason: null, payoff_cents: null, settles_first_cents: 0, installments: [], ...over,
});

export const staffLoan = (over: Partial<StaffLoan> = {}): StaffLoan => ({
  ...summary, status: "requested", client: { id: 7, name: "Ana Client" }, manager: null, decided_by: null, decision_reason: null, installments_paid: 0,
  next_due_on: null, overdue_cents: 0, ...over,
});

export const manager = (over: Partial<ManagerRow> = {}): ManagerRow => ({
  id: 3, name: "Mia Manager", email: "mia@kinko.test", access_blocked: false, clients: 2, deposits_cents: 0, credit_cents: 0, overdue_cents: 0, overdue_clients: 0,
  contracts: 2, loans: 1, loan_volume_cents: 400_00, cards: 1, card_volume_cents: 1_000_00, contacts: 5, last_contract_at: AT, ...over,
});

export const blockRequest = (over: Partial<BlockRequest> = {}): BlockRequest => ({
  id: "b1", status: "pending", reason: "Stolen phone", client: { id: 7, name: "Ana Client" }, requested_by: "Mia Manager", created_at: AT, decided_by: null,
  decided_at: null, decision_reason: null, ...over,
});

export const clientRow = (over: Partial<ClientRow> = {}): ClientRow => ({
  id: 7, name: "Ana Client", user_type: "individual", access_blocked: false, manager: null, balance_cents: 300_00, credit_cents: 0, overdue_cents: 0, days_late: 0,
  client_since: AT, ...over,
});

const can = { decide_application: false, change_limits: false, offer_loan: false, block_access: false, unblock_access: false, request_access_block: false };

export const profile = (over: Partial<Omit<ClientProfile, "can">> & { can?: Partial<ClientProfile["can"]> } = {}): ClientProfile => ({
  client: { id: 7, name: "Ana Client", full_name: "Ana Client", email: "ana@kinko.test", phone: "555-0100", user_type: "individual", business_sector: null, city: "Austin", state: "TX", client_since: AT, manager: null },
  access: { blocked: false, blocked_at: null, reason: null, requests: [] },
  account: { status: "active", balance_cents: 300_00, overdraft_limit_cents: 0, opened_at: AT },
  card: null,
  exposure: { total_cents: 0, authority_cents: 10_000_00 },
  overdue: null,
  application: null,
  score: { score: 70, suggested_limit_cents: 1_000_00, flags: { insufficient_history: false }, inputs: { average_monthly_income_cents: 0, average_balance_cents: 0, months_with_income: 0 } } as unknown as ClientProfile["score"],
  loans: [],
  interactions: [],
  allowed_limits_cents: [0, 1_000_00, 5_000_00],
  loan_terms: terms,
  ...over,
  can: { ...can, ...over.can },
});

export const portfolio = (over: Partial<PortfolioOverview> = {}): PortfolioOverview => ({
  days: 30, clients: 2, deposits_cents: 900_00, credit_cents: 0, overdue_cents: 0, overdue_clients: 0, authority_cents: 10_000_00, performance: null,
  work: { applications: [], loan_requests: [], follow_ups: [], offers_waiting: 0, waiting_for_general_manager: 0 }, opportunities: [], ...over,
});

export const aging = [
  { bucket: "1-30", amount_cents: 100_00, clients: 1 },
  { bucket: "31-60", amount_cents: 0, clients: 0 },
  { bucket: "61-90", amount_cents: 0, clients: 0 },
  { bucket: "90+", amount_cents: 0, clients: 0 },
];

export const bank = (difference = 0): BankOverview =>
  ({
    days: 30,
    money: { deposits_cents: 1_000_00, own_money_cents: 10_00, loans_cents: 0, card_cents: 0, overdraft_cents: 0, credit_cents: 600_00, cash_cents: 1_010_00, ledger_difference_cents: difference, loan_to_deposit_bps: 6_000 },
    risk: { overdue_cents: difference ? 100_00 : 0, overdue_clients: 0, overdue_bps: 0, top10_deposits_bps: 1_000, aging },
    growth: { revenue_cents: 5_00, new_clients: 1, months: Array.from({ length: 12 }, (_, i) => ({ month: `2025-${String(i + 1).padStart(2, "0")}`, client_balances_cents: i * 100, revenue_cents: 0, new_clients: 0 })) },
    people: { clients: 5, clients_without_manager: 0, employees: 3, account_managers: 1, general_managers: 1, admins: 1 },
    contracts: { loans: 1, loan_volume_cents: 400_00, cards: 1, card_volume_cents: 0 },
    managers: [manager()],
    pending: { applications: 0, loans: difference ? 1 : 0, block_requests: 0 },
  }) as unknown as BankOverview;
