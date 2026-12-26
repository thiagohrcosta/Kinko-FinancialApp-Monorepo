// Words and rules of the staff workspaces. No I/O: unit tested.
import type { Role } from "./session";

export const BLOCKED_MESSAGE = "Your access to Kinko is blocked. Contact support to get it back.";

export const STAFF_TITLES: Partial<Record<Role, string>> = {
  admin: "Kinko admin",
  account_manager: "Account manager",
  general_manager: "General manager",
};

/** Employees start where they work; everyone else, in their account. */
export function homeFor(role: Role | undefined) {
  if (role === "general_manager") return "/dashboard/management";
  if (role === "account_manager") return "/dashboard/portfolio";
  return "/dashboard";
}

const WHOLE_DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
// A ledger difference is an error even when it is one cent: never rounded.
const EXACT_DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const COMPACT_DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 });

/** 123456 → "$1,235": for totals, where cents are noise. */
export const dollars = (cents: number) => WHOLE_DOLLARS.format(cents / 100);
/** 7513948800 → "$75.1M", 28010 → "$280": for axes. */
export const compactDollars = (cents: number) => (Math.abs(cents) < 100_000 ? dollars(cents) : COMPACT_DOLLARS.format(cents / 100));
/** 458 → "4.6%"; null (nothing to divide by) → "—" */
export const ratio = (bps: number | null) => (bps === null ? "—" : `${(bps / 100).toFixed(1)}%`);

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export const LOAN_KINDS = { personal: "Personal loan", financing: "Financing" } as const;

export const LOAN_STATUSES: Record<string, { label: string; tone: Tone }> = {
  requested: { label: "In review", tone: "warning" },
  pending_approval: { label: "With the general manager", tone: "warning" },
  offered: { label: "Offer waiting", tone: "warning" },
  active: { label: "Active", tone: "good" },
  paid: { label: "Paid", tone: "neutral" },
  declined: { label: "Declined", tone: "bad" },
  refused: { label: "Refused by the client", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

/** The same loan, in words for the person who asked for it. */
export function customerLoanStatus(status: string) {
  const { label, tone } = LOAN_STATUSES[status];
  if (status === "offered") return { label: "Your answer needed", tone };
  if (status === "refused") return { label: "You said no", tone };
  return { label, tone };
}

export type Tone = "good" | "warning" | "bad" | "neutral";

const ACTIONS: Record<string, string> = {
  "client.view": "viewed the client",
  "client.assigned": "changed the account manager",
  "staff.hired": "hired as account manager",
  "staff.dismissed": "dismissed as account manager",
  "access.blocked": "blocked the login",
  "access.unblocked": "unblocked the login",
  "access.block_requested": "asked to block the login",
  "access.block_rejected": "rejected the block request",
  "loan.offered": "offered a loan",
  "loan.pending_approval": "proposed a loan above their authority",
  "loan.declined": "declined a loan",
  "credit_application.view": "viewed a credit request",
  "credit_application.approved": "approved a credit request",
  "credit_application.declined": "declined a credit request",
  "credit_application.escalated": "proposed limits above their authority",
  "credit_limits.change": "changed credit limits",
};

export const actionText = (action: string) => ACTIONS[action] ?? action.replace(/[._]/g, " ");

export type BankFigures = {
  days: number;
  money: { ledger_difference_cents: number; loan_to_deposit_bps: number | null };
  risk: { overdue_bps: number | null; overdue_cents: number; top10_deposits_bps: number; aging: { bucket: string; amount_cents: number }[] };
  people: { clients: number; clients_without_manager: number };
  managers: { name: string; clients: number; contracts: number }[];
  pending: { applications: number; loans: number; block_requests: number };
};

export type Insight = { tone: Exclude<Tone, "neutral"> | "info"; text: string; href?: string };

/**
 * What a general manager should look at first, worst first. The limits are
 * Kinko's own starting points (docs/staff-roles.md), not regulation.
 */
export function bankInsights(bank: BankFigures): Insight[] {
  const found: Insight[] = [];
  const { money, risk, people, managers, pending } = bank;

  if (money.ledger_difference_cents !== 0) {
    found.push({ tone: "bad", text: `The ledger doesn't add up: ${EXACT_DOLLARS.format(money.ledger_difference_cents / 100)} has no other side. Ask engineering to look at it today.` });
  }
  const over90 = risk.aging.find((b) => b.bucket === "90+")?.amount_cents ?? 0;
  if (over90 > 0) {
    found.push({ tone: "bad", text: `${dollars(over90)} is more than 90 days late.`, href: "/dashboard/portfolio/collections" });
  }
  if ((risk.overdue_bps ?? 0) >= 500) {
    found.push({ tone: "warning", text: `${ratio(risk.overdue_bps)} of the credit is overdue (${dollars(risk.overdue_cents)}).`, href: "/dashboard/portfolio/collections" });
  }

  const waiting = pending.applications + pending.loans + pending.block_requests;
  if (waiting > 0) {
    found.push({ tone: "warning", text: `${plural(waiting, "decision")} ${waiting === 1 ? "waits" : "wait"} for you.`, href: "/dashboard/management/approvals" });
  }
  const idle = managers.filter((m) => m.contracts === 0);
  if (idle.length > 0) {
    found.push({ tone: "warning", text: `No contracts in ${bank.days} days: ${idle.map((m) => m.name).join(", ")}.`, href: "/dashboard/management/team" });
  }
  if (risk.top10_deposits_bps >= 5_000 && people.clients > 20) {
    found.push({ tone: "warning", text: `The ten largest clients hold ${ratio(risk.top10_deposits_bps)} of the deposits: losing one would be felt.` });
  }

  const lent = money.loan_to_deposit_bps;
  if (lent !== null && lent >= 9_000) {
    found.push({ tone: "warning", text: `Credit is ${ratio(lent)} of the deposits: little is left for withdrawals.` });
  } else if (lent !== null && lent < 3_000) {
    found.push({ tone: "info", text: `Only ${ratio(lent)} of the deposits are lent: there is room to offer credit.` });
  }
  if (people.clients_without_manager > 0) {
    found.push({ tone: "info", text: `${plural(people.clients_without_manager, "client")} without an account manager.`, href: "/dashboard/management/clients?filter=unassigned" });
  }
  return found;
}
