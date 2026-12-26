import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getApplication, type Score } from "@/lib/credit";
import { day, money, ordinal } from "@/lib/credit-text";
import { monthLabel } from "@/lib/format";
import { CardSkeleton } from "../../../_components/skeleton";
import { notFoundForOthers } from "../../_components";
import { DecisionForm } from "../../forms";

export const metadata: Metadata = { title: "Credit request · Kinko" };

const POINTS: Record<string, [string, number]> = {
  regular_income: ["Months with income", 25],
  income_level: ["Average income", 25],
  balance_kept: ["Balance kept", 20],
  money_in_vs_out: ["Months in the black", 15],
  account_age: ["Account age", 15],
};

const PENALTIES: Record<string, string> = {
  overdue_invoices: "Overdue invoices",
  late_loan_installments: "Late loan installments",
  negative_balance: "Negative balance",
  blocked: "Blocked account",
};

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-black/5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2">
          <dt className="text-muted">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ScorePanel({ score }: { score: Score }) {
  return (
    <section className="panel space-y-4 p-5">
      <div className="flex items-end justify-between">
        <h2 className="font-bold">Score, last 24 months</h2>
        <p className="text-3xl font-bold tabular-nums">
          {score.score}
          <span className="text-base font-medium text-muted"> / 100</span>
        </p>
      </div>
      {score.flags.insufficient_history && (
        <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Less than 6 months of history: the score says little about this customer.
        </p>
      )}
      <Facts
        rows={[
          ...Object.entries(score.points).map(([key, value]): [string, React.ReactNode] => [POINTS[key]?.[0] ?? key, `${value} / ${POINTS[key]?.[1] ?? "?"}`]),
          ...Object.entries(score.penalties)
            .filter(([, value]) => value > 0)
            .map(([key, value]): [string, React.ReactNode] => [PENALTIES[key] ?? key, `−${value}`]),
        ]}
      />
      <Facts
        rows={[
          ["Average monthly income", money(score.inputs.average_monthly_income_cents)],
          ["Average balance", money(score.inputs.average_balance_cents)],
          ["Account age", `${score.inputs.account_age_months} months`],
          ["Suggested limit", <strong key="limit">{money(score.suggested_limit_cents)}</strong>],
        ]}
      />
    </section>
  );
}

function Months({ months }: { months: Score["months"] }) {
  return (
    <section className="panel p-5">
      <h2 className="font-bold">Money in and out, by month</h2>
      {months.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No movements.</p>
      ) : (
        <div className="mt-2 max-h-96 overflow-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-2 font-medium">Month</th>
                <th className="py-2 text-right font-medium">In</th>
                <th className="py-2 text-right font-medium">Out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {months.toReversed().map((m) => (
                <tr key={m.month}>
                  <td className="py-2">{monthLabel(m.month)}</td>
                  <td className="py-2 text-right text-credit">{money(m.income_cents)}</td>
                  <td className="py-2 text-right text-debit">{money(m.spending_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

async function Application({ params }: { params: PageProps<"/dashboard/admin/applications/[id]">["params"] }) {
  const { id } = await params;
  const a = await getApplication(id).catch(notFoundForOthers);
  const { applicant, account } = a;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <section className="panel p-5">
          <h1 className="text-xl font-bold">{a.applicant_name}</h1>
          <Facts
            rows={[
              ["Name", applicant.name],
              ["Email", applicant.email],
              ["Type", applicant.user_type],
              ...(applicant.business_sector ? ([["Sector", applicant.business_sector]] as [string, React.ReactNode][]) : []),
              ["City", [applicant.city, applicant.state].filter(Boolean).join(", ") || "—"],
              ["Customer since", day(applicant.customer_since)],
              ["Account", account.status],
              ["Balance now", money(account.balance_cents)],
              ["Invoice due day", ordinal(a.due_day)],
              ["Requested", day(a.created_at)],
            ]}
          />
        </section>
        <section className="panel space-y-4 p-5">
          <h2 className="font-bold">Decision</h2>
          {a.can_decide ? (
            <DecisionForm id={a.id} options={a.allowed_limits_cents} suggested={a.score.suggested_limit_cents} />
          ) : a.status === "pending" ? (
            <p className="text-sm text-muted">This is your own request: another admin has to decide it.</p>
          ) : (
            <Facts
              rows={[
                ["Result", a.status],
                ["Card limit", a.card_limit_cents === null ? "—" : money(a.card_limit_cents)],
                ["Overdraft limit", a.overdraft_limit_cents === null ? "—" : money(a.overdraft_limit_cents)],
                ["Reason", a.decision_reason ?? "—"],
                ["Decided by", a.decided_by ?? "—"],
                ["Decided on", a.decided_at ? day(a.decided_at) : "—"],
              ]}
            />
          )}
        </section>
      </div>
      <div className="space-y-5">
        <ScorePanel score={a.score} />
        <Months months={a.score.months} />
      </div>
    </div>
  );
}

export default function ApplicationPage({ params }: PageProps<"/dashboard/admin/applications/[id]">) {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link href="/dashboard/admin" className="text-sm font-semibold text-kinko-link hover:underline">
        ← Credit requests
      </Link>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Application params={params} />
      </Suspense>
    </div>
  );
}
