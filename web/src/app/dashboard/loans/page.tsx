import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { money, percent } from "@/lib/credit-text";
import { listLoans } from "@/lib/loans";
import { LOAN_KINDS, LOAN_STATUSES } from "@/lib/staff-text";
import { CardSkeleton } from "../_components/skeleton";
import { Badge, Empty, PageTitle, Panel } from "../_components/staff-ui";
import { RequestLoanForm } from "./forms";

export const metadata: Metadata = { title: "Loans · Kinko" };

const OPEN = ["requested", "offered"];

async function Loans() {
  const { terms, data } = await listLoans();
  const waiting = data.some((l) => OPEN.includes(l.status));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Panel title="Your loans">
        {data.length === 0 ? (
          <Empty>You have no loans.</Empty>
        ) : (
          <ul className="divide-y divide-black/5">
            {data.map((l) => {
              const status = LOAN_STATUSES[l.status];
              return (
                <li key={l.id}>
                  <Link href={`/dashboard/loans/${l.id}`} className="flex items-start justify-between gap-3 rounded-lg px-1 py-3 text-sm hover:bg-sakura">
                    <span>
                      <span className="block font-semibold">{l.purpose}</span>
                      <span className="block text-xs text-[#6b6b6b]">
                        {LOAN_KINDS[l.kind]} · {money(l.principal_cents)} in {l.months} x {money(l.installment_cents)}
                      </span>
                      {l.status === "declined" && l.reason && <span className="block text-xs text-[#6b6b6b]">“{l.reason}”</span>}
                    </span>
                    <Badge tone={status.tone}>{l.status === "refused" ? "You said no" : l.status === "offered" ? "Your answer needed" : status.label}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title="Ask for a loan" note="Asking is free. You see every installment and the total before you accept.">
        {waiting ? <Empty>You already have a request or an offer waiting. Answer it before asking for another.</Empty> : <RequestLoanForm terms={terms} />}
        <p className="mt-4 text-xs text-[#6b6b6b]">
          {terms.products.map((p) => `${LOAN_KINDS[p.kind]}: ${percent(p.monthly_rate_bps)} a month, up to ${p.max_months} months.`).join(" ")} A late installment
          costs {percent(terms.late_fee_bps)} once plus {percent(terms.late_monthly_rate_bps)} a month, charged by the day.
        </p>
      </Panel>
    </div>
  );
}

export default function LoansPage() {
  return (
    <div className="space-y-5">
      <PageTitle title="Loans">Personal loans, and financing for one purchase.</PageTitle>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Loans />
      </Suspense>
    </div>
  );
}
