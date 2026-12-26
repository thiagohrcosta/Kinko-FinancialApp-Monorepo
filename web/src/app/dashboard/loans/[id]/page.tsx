import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { day, money, percent } from "@/lib/credit-text";
import { formatTime } from "@/lib/format";
import { getLoan, type Installment, type SchedulePart } from "@/lib/loans";
import { LOAN_KINDS, customerLoanStatus } from "@/lib/staff-text";
import { CardSkeleton } from "../../_components/skeleton";
import { Badge, Facts, PageTitle, Panel } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";
import { AcceptLoanForm, AutopayForm, PayInstallmentForm, PayOffForm, RefuseLoanForm } from "../forms";

export const metadata: Metadata = { title: "Loan · Kinko" };

const TONES = { paid: "good", overdue: "bad", open: "neutral" } as const;

function Schedule({ parts }: { parts: (SchedulePart & Partial<Installment>)[] }) {
  return (
    <div className="max-h-[32rem] overflow-auto">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="text-xs text-[#6b6b6b]">
          <tr>
            <th className="py-2 font-medium">#</th>
            <th className="py-2 font-medium">Due</th>
            <th className="py-2 text-right font-medium">Interest</th>
            <th className="py-2 text-right font-medium">Installment</th>
            <th className="py-2 text-right font-medium" />
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {parts.map((p) => (
            <tr key={p.number}>
              <td className="py-2">{p.number}</td>
              <td className="py-2">{day(p.due_on)}</td>
              <td className="py-2 text-right">{money(p.interest_cents)}</td>
              <td className="py-2 text-right font-medium">
                {money(p.paid_cents ?? p.amount_cents + (p.late_charges_cents ?? 0))}
                {(p.late_charges_cents ?? 0) > 0 && <span className="block text-xs text-kinko">{money(p.late_charges_cents!)} late charges</span>}
              </td>
              <td className="py-2 pl-3 text-right">{p.status && <Badge tone={TONES[p.status]}>{p.status}</Badge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Debts are paid first (AGENTS.md, section 3): the customer must know before accepting. */
const settledFirst = (principal: number, debts: number): [string, React.ReactNode][] => [
  ["Pays first what is overdue or below zero", money(debts)],
  ["Left for you to use", money(principal - debts)],
];

async function Loan({ params }: { params: PageProps<"/dashboard/loans/[id]">["params"] }) {
  const loan = await getLoan((await params).id).catch(notFoundForOthers);
  const status = customerLoanStatus(loan.status);
  const parts = loan.schedule ?? loan.installments;
  const next = loan.installments.find((i) => i.status !== "paid");

  return (
    <div className="space-y-5">
      <PageTitle title={loan.purpose} actions={<Badge tone={status.tone}>{status.label}</Badge>}>
        {LOAN_KINDS[loan.kind]}
      </PageTitle>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Panel title="Costs">
            <Facts
              rows={[
                ["Loan", money(loan.principal_cents)],
                ...(loan.settles_first_cents ? settledFirst(loan.principal_cents, loan.settles_first_cents) : []),
                ["Installments", `${loan.months} x ${money(loan.installment_cents)}`],
                ["Interest", `${percent(loan.monthly_rate_bps)} a month · ${money(loan.interest_cents)}`],
                ["Total to pay", <strong key="total">{money(loan.total_cents)}</strong>],
                ["If an installment is late", `${percent(loan.terms.late_fee_bps)} once, plus ${percent(loan.terms.late_monthly_rate_bps)} a month by the day`],
                ...(loan.status === "active" ? ([["Principal left", money(loan.outstanding_cents)]] as [string, React.ReactNode][]) : []),
                ["Your balance", money(loan.balance_cents)],
              ]}
            />
          </Panel>
          {loan.reason && <Panel title="Why Kinko said no">{loan.reason}</Panel>}
          {loan.status === "offered" && (
            <Panel title="Your answer" note={`This offer is valid until ${day(loan.offer_expires_at!)}, ${formatTime(loan.offer_expires_at!)} UTC.`}>
              <div className="space-y-3">
                <AcceptLoanForm id={loan.id} principal={loan.principal_cents} />
                <RefuseLoanForm id={loan.id} label="Refuse this offer" />
              </div>
            </Panel>
          )}
          {loan.status === "requested" && (
            <Panel title="In review" note="You'll see the answer here. Nothing is charged until you accept.">
              <RefuseLoanForm id={loan.id} label="Cancel my request" />
            </Panel>
          )}
          {loan.status === "active" && next && (
            <Panel title="Pay" note="From your account balance, never from the overdraft.">
              <div className="space-y-5">
                <PayInstallmentForm key={next.number} id={loan.id} number={next.number} amount={next.amount_cents + next.late_charges_cents} />
                {loan.payoff_cents !== null && loan.installments.filter((i) => i.status !== "paid").length > 1 && <PayOffForm id={loan.id} amount={loan.payoff_cents} />}
                <AutopayForm key={String(loan.autopay)} id={loan.id} autopay={loan.autopay} />
              </div>
            </Panel>
          )}
        </div>
        {parts.length > 0 && (
          <Panel title={loan.schedule ? "Installments, if you accept today" : "Installments"}>
            <Schedule parts={parts} />
          </Panel>
        )}
      </div>
    </div>
  );
}

export default function LoanPage({ params }: PageProps<"/dashboard/loans/[id]">) {
  return (
    <div className="space-y-5">
      <Link href="/dashboard/loans" className="text-sm font-semibold text-kinko-link hover:underline">
        ← Loans
      </Link>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Loan params={params} />
      </Suspense>
    </div>
  );
}
