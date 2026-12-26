import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { day, money, percent } from "@/lib/credit-text";
import { getApprovals } from "@/lib/staff";
import { LOAN_KINDS } from "@/lib/staff-text";
import { CardSkeleton } from "../../_components/skeleton";
import { Empty, PageTitle, Panel } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";
import { LoanDecisionForm } from "../../portfolio/forms";
import { BlockRequestForm } from "../forms";

export const metadata: Metadata = { title: "Approvals · Kinko" };

async function Approvals() {
  const { applications, loans, block_requests: blocks } = await getApprovals().catch(notFoundForOthers);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <Panel title={`Loans (${loans.length})`} note="Above the account manager's authority, or from people without a manager.">
          {loans.length === 0 && <Empty>None waiting.</Empty>}
          <ul className="divide-y divide-black/5">
            {loans.map((l) => (
              <li key={l.id} className="space-y-3 py-3 text-sm">
                <div>
                  <p className="font-semibold">
                    {l.client.name} · {money(l.principal_cents)}
                  </p>
                  <p className="text-xs text-[#6b6b6b]">
                    {LOAN_KINDS[l.kind]} for “{l.purpose}”: {l.months} x {money(l.installment_cents)} at {percent(l.monthly_rate_bps)} a month ·{" "}
                    {l.manager ? `proposed by ${l.manager}` : "asked by the client"} on {day(l.created_at)}
                  </p>
                  <Link href={`/dashboard/portfolio/clients/${l.client.id}`} className="text-xs font-semibold text-kinko-link hover:underline">
                    See the client first
                  </Link>
                </div>
                <LoanDecisionForm loanId={l.id} name={l.client.name} principal={l.principal_cents} />
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={`Cards and overdrafts (${applications.length})`} note="Open one to see the score and decide.">
          {applications.length === 0 && <Empty>None waiting.</Empty>}
          <ul className="divide-y divide-black/5 text-sm">
            {applications.map((a) => (
              <li key={a.id} className="py-3">
                <Link
                  href={a.client.employee ? `/dashboard/admin/applications/${a.id}` : `/dashboard/portfolio/clients/${a.client.id}`}
                  className="font-semibold hover:text-kinko hover:underline"
                >
                  {a.client.name}
                </Link>
                <span className="block text-xs text-[#6b6b6b]">
                  {a.proposed_by && a.card_limit_cents !== null && a.overdraft_limit_cents !== null
                    ? `${a.proposed_by} proposed a card of ${money(a.card_limit_cents)} and an overdraft of ${money(a.overdraft_limit_cents)}`
                    : `Asked on ${day(a.created_at)}, no account manager`}
                  {a.reason && `: “${a.reason}”`}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title={`Login blocks (${blocks.length})`} note="Blocks the login only. The bank account keeps its balance and still receives money.">
        {blocks.length === 0 && <Empty>None waiting.</Empty>}
        <ul className="divide-y divide-black/5">
          {blocks.map((b) => (
            <li key={b.id} className="space-y-3 py-3 text-sm">
              <div>
                <Link href={`/dashboard/portfolio/clients/${b.client.id}`} className="font-semibold hover:text-kinko hover:underline">
                  {b.client.name}
                </Link>
                <p>“{b.reason}”</p>
                <p className="text-xs text-[#6b6b6b]">
                  {b.requested_by} · {day(b.created_at)}
                </p>
              </div>
              <BlockRequestForm id={b.id} name={b.client.name} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

export default function ApprovalsPage() {
  return (
    <div className="space-y-5">
      <PageTitle title="Approvals">What only a general manager can decide.</PageTitle>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Approvals />
      </Suspense>
    </div>
  );
}
