import "server-only";
import { authFetch } from "./api";
import type { Score } from "./credit";
import type { LoanSummary, LoanTerms } from "./loans";
import type { BankFigures } from "./staff-text";

// Rails answers 404 to anyone without the role, and to an account manager who
// asks for someone else's client.

export const PERIODS = [30, 90, 365] as const;

export function parsePeriod(raw: string | string[] | undefined) {
  return PERIODS.find((d) => String(d) === raw) ?? 30;
}

type Named = { id: number; name: string };

export type StaffLoan = LoanSummary & {
  client: Named;
  manager: string | null;
  decided_by: string | null;
  decision_reason: string | null;
  installments_paid: number;
  next_due_on: string | null;
  overdue_cents: number;
};

export type BlockRequest = {
  id: string;
  status: "pending" | "approved" | "rejected";
  reason: string;
  client: Named;
  requested_by: string;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
};

export type InteractionKind = "note" | "call" | "email" | "meeting" | "collection";

export type Interaction = {
  id: number;
  kind: InteractionKind;
  body: string;
  author: string;
  created_at: string;
  follow_up_on: string | null;
  follow_up_done_at: string | null;
  promised_cents: number | null;
};

type WorkItem = { client_id: number; client_name: string };

export type PortfolioOverview = {
  days: number;
  clients: number;
  deposits_cents: number;
  credit_cents: number;
  overdue_cents: number;
  overdue_clients: number;
  authority_cents: number;
  performance: { contracts: number; loans: number; loan_volume_cents: number; cards: number; card_volume_cents: number; contacts: number } | null;
  work: {
    applications: (WorkItem & { created_at: string })[];
    loan_requests: (WorkItem & { amount_cents: number; created_at: string })[];
    follow_ups: (WorkItem & { id: number; body: string; follow_up_on: string; promised_cents: number | null })[];
    offers_waiting: number;
    waiting_for_general_manager: number;
  };
  opportunities: (WorkItem & { balance_cents: number })[];
};

export type ClientRow = {
  id: number;
  name: string;
  user_type: "individual" | "business";
  access_blocked: boolean;
  manager: Named | null;
  balance_cents: number;
  credit_cents: number;
  overdue_cents: number;
  days_late: number;
  client_since: string;
};

export type Debt = { kind: "card_invoice" | "loan" | "overdraft"; amount_cents: number; days_late: number };
export type Overdue = { overdue_cents: number; days_late: number; bucket: string; debts: Debt[] };
export type Aging = { bucket: string; amount_cents: number; clients: number }[];

export type ClientProfile = {
  client: {
    id: number;
    name: string;
    full_name: string;
    email: string;
    phone: string;
    user_type: "individual" | "business";
    business_sector: string | null;
    city: string;
    state: string;
    client_since: string;
    manager: Named | null;
  };
  access: { blocked: boolean; blocked_at: string | null; reason: string | null; requests: BlockRequest[] };
  account: { status: "active" | "blocked"; balance_cents: number; overdraft_limit_cents: number; opened_at: string };
  card: { status: "active" | "blocked"; limit_cents: number; debt_cents: number; available_cents: number; due_day: number } | null;
  exposure: { total_cents: number; authority_cents: number };
  overdue: Overdue | null;
  application: {
    id: string;
    due_day: number;
    created_at: string;
    escalation: { by: string; at: string; reason: string | null; card_limit_cents: number; overdraft_limit_cents: number } | null;
  } | null;
  score: Omit<Score, "version">;
  loans: StaffLoan[];
  interactions: Interaction[];
  allowed_limits_cents: number[];
  loan_terms: LoanTerms;
  can: {
    decide_application: boolean;
    change_limits: boolean;
    offer_loan: boolean;
    block_access: boolean;
    unblock_access: boolean;
    request_access_block: boolean;
  };
};

export type Collections = {
  total_cents: number;
  clients: number;
  aging: Aging;
  data: (Overdue & {
    client_id: number;
    client_name: string;
    phone: string;
    manager: string | null;
    last_contact_at: string | null;
    next_step: { on: string; promised_cents: number | null } | null;
  })[];
};

export type ManagerRow = {
  id: number;
  name: string;
  email: string;
  access_blocked: boolean;
  clients: number;
  deposits_cents: number;
  credit_cents: number;
  overdue_cents: number;
  overdue_clients: number;
  contracts: number;
  loans: number;
  loan_volume_cents: number;
  cards: number;
  card_volume_cents: number;
  contacts: number;
  last_contract_at: string | null;
};

export type BankOverview = BankFigures & {
  money: {
    cash_cents: number;
    deposits_cents: number;
    own_money_cents: number;
    credit_cents: number;
    overdraft_cents: number;
    card_cents: number;
    loans_cents: number;
  };
  risk: { overdue_clients: number; aging: Aging };
  growth: {
    new_clients: number;
    revenue_cents: number;
    months: { month: string; new_clients: number; revenue_cents: number; client_balances_cents: number }[];
  };
  people: { employees: number; account_managers: number; general_managers: number; admins: number; blocked_logins: number };
  contracts: { loans: number; loan_volume_cents: number; cards: number; card_volume_cents: number };
  managers: ManagerRow[];
};

export type Approvals = {
  applications: {
    id: string;
    client: Named & { employee: boolean };
    created_at: string;
    proposed_by: string | null;
    card_limit_cents: number | null;
    overdraft_limit_cents: number | null;
    reason: string | null;
  }[];
  loans: StaffLoan[];
  block_requests: BlockRequest[];
};

export type ActivityEvent = {
  id: number;
  at: string;
  actor: string;
  action: string;
  about: (Named & { client: boolean }) | null;
  reason: string | null;
};

export type BlockedLogin = { id: number; name: string; role: string; blocked: boolean; blocked_at: string | null; reason: string | null };

function send<T>(method: "POST" | "PATCH" | "DELETE", path: string, body: unknown = {}) {
  return authFetch<T>(`/api/v1/${path}`, { method, body: JSON.stringify(body) });
}

function query(params: Record<string, string | number | undefined>) {
  const set = Object.entries(params).filter(([, value]) => value !== undefined && value !== "");
  return new URLSearchParams(set.map(([key, value]) => [key, String(value)])).toString();
}

const segment = encodeURIComponent;
const client = (id: number, action = "") => `portfolio/clients/${segment(id)}${action}`;

// ---- Portfolio: an account manager's clients; every client for a general manager

export const getPortfolio = (days: number) => authFetch<PortfolioOverview>(`/api/v1/portfolio/overview?days=${days}`);
export const getCollections = () => authFetch<Collections>("/api/v1/portfolio/collections");
export const getClient = (id: string) => authFetch<ClientProfile>(`/api/v1/portfolio/clients/${segment(id)}`);

export function listClients(params: { q?: string; filter?: string; manager_id?: string; page?: number }) {
  return authFetch<{ data: ClientRow[]; page: number; per_page: number; total: number }>(`/api/v1/portfolio/clients?${query(params)}`);
}

type Limits = { card_limit_cents: number; overdraft_limit_cents: number; reason: string };

export const approveClientCredit = (id: number, input: Limits) => send<ClientProfile>("POST", client(id, "/application/approval"), input);
export const declineClientCredit = (id: number, reason: string) => send<ClientProfile>("POST", client(id, "/application/decline"), { reason });
export const changeClientLimits = (id: number, input: Limits) => send<ClientProfile>("PATCH", client(id, "/limits"), input);
export const offerLoan = (id: number, input: { kind: string; amount_cents: number; months: number; purpose: string }) =>
  send<StaffLoan>("POST", client(id, "/loans"), input);
export const approveLoan = (id: string) => send<StaffLoan>("POST", `portfolio/loans/${segment(id)}/approval`);
export const declineLoan = (id: string, reason: string) => send<StaffLoan>("POST", `portfolio/loans/${segment(id)}/decline`, { reason });
export const addInteraction = (id: number, input: { kind: string; body: string; follow_up_on?: string; promised_cents?: number }) =>
  send<Interaction>("POST", client(id, "/interactions"), input);
export const completeFollowUp = (id: number) => send<Interaction>("POST", `portfolio/interactions/${segment(id)}/completion`);
export const requestAccessBlock = (id: number, reason: string) => send<BlockRequest>("POST", client(id, "/access_block_requests"), { reason });

// ---- Management: general managers only

export const getBankOverview = (days: number) => authFetch<BankOverview>(`/api/v1/management/overview?days=${days}`);
export const getApprovals = () => authFetch<Approvals>("/api/v1/management/approvals");
export const getStaff = (days: number) =>
  authFetch<{ days: number; managers: ManagerRow[]; others: (Named & { email: string; role: string; access_blocked: boolean })[] }>(
    `/api/v1/management/staff?days=${days}`,
  );
export const getActivity = (params: { views?: string; before?: string }) =>
  authFetch<{ data: ActivityEvent[]; next_before: number | null }>(`/api/v1/management/activity?${query(params)}`);
export const listBlockedLogins = () => authFetch<{ data: BlockedLogin[] }>("/api/v1/management/access_blocks");

export const hireManager = (email: string) => send<Named>("POST", "management/staff", { email });
export const dismissManager = (id: number) => send<Named>("DELETE", `management/staff/${segment(id)}`);
export const assignClients = (clientIds: number[], managerId: number | null) =>
  send<{ assigned: number }>("POST", "management/assignments", { client_ids: clientIds, manager_id: managerId });
export const blockAccess = (userId: number, reason: string) => send<BlockedLogin>("POST", "management/access_blocks", { user_id: userId, reason });
export const unblockAccess = (userId: number, reason: string) => send<BlockedLogin>("DELETE", `management/access_blocks/${segment(userId)}`, { reason });
export const approveBlockRequest = (id: string) => send<BlockRequest>("POST", `management/access_block_requests/${segment(id)}/approval`);
export const rejectBlockRequest = (id: string, reason: string) =>
  send<BlockRequest>("POST", `management/access_block_requests/${segment(id)}/rejection`, { reason });
