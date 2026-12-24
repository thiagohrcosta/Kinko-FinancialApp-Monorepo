import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { day, money } from "@/lib/credit-text";
import { getCollections, type Debt } from "@/lib/staff";
import { plural } from "@/lib/staff-text";
import { CardSkeleton } from "../../_components/skeleton";
import { AgingBars, Empty, PageTitle, Panel, Tile } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";

export const metadata: Metadata = { title: "Collections · Kinko" };

const DEBTS: Record<Debt["kind"], string> = { card_invoice: "card invoice", loan: "loan", overdraft: "overdraft" };

async function Collections() {
  const queue = await getCollections().catch(notFoundForOthers);
  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="grid gap-3">
          <Tile label="Overdue" value={money(queue.total_cents)} alert={queue.total_cents > 0} />
          <Tile label="Clients late" value={String(queue.clients)} />
        </div>
        <Panel title="How old it is" className="lg:col-span-2">
          <AgingBars aging={queue.aging} />
        </Panel>
      </div>
      <Panel title="Who to call" note="Oldest debt first, then the largest.">
        {queue.data.length === 0 ? (
          <Empty>Nobody is late.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs text-[#6b6b6b]">
                <tr>
                  <th className="py-2 font-medium">Client</th>
                  <th className="py-2 text-right font-medium">Overdue</th>
                  <th className="py-2 pl-6 font-medium">Late</th>
                  <th className="py-2 font-medium">Last contact</th>
                  <th className="py-2 font-medium">Next step</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/5">
                {queue.data.map((c) => (
                  <tr key={c.client_id} className="align-top hover:bg-sakura">
                    <td className="py-2.5 pr-3">
                      <Link href={`/dashboard/portfolio/clients/${c.client_id}`} className="font-semibold hover:text-kinko hover:underline">
                        {c.client_name}
                      </Link>
                      <span className="block text-xs text-[#6b6b6b]">
                        {c.phone}
                        {c.manager && ` · ${c.manager}`}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <span className="font-semibold tabular-nums">{money(c.overdue_cents)}</span>
                      <span className="block text-xs text-[#6b6b6b]">{c.debts.map((d) => DEBTS[d.kind]).join(", ")}</span>
                    </td>
                    <td className="py-2.5 pl-6 tabular-nums">{plural(c.days_late, "day")}</td>
                    <td className="py-2.5">{c.last_contact_at ? day(c.last_contact_at) : <span className="font-semibold text-kinko">Never</span>}</td>
                    <td className="py-2.5">
                      {c.next_step ? (
                        <>
                          {day(c.next_step.on)}
                          {c.next_step.promised_cents !== null && <span className="block text-xs text-[#6b6b6b]">promised {money(c.next_step.promised_cents)}</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export default function CollectionsPage() {
  return (
    <div className="space-y-5">
      <PageTitle title="Collections">Overdue card invoices and loan installments, and overdrafts past their free period.</PageTitle>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Collections />
      </Suspense>
    </div>
  );
}
