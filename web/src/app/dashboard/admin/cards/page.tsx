import type { Metadata } from "next";
import { Suspense } from "react";
import { listCards } from "@/lib/credit";
import { money } from "@/lib/credit-text";
import { CardSkeleton } from "../../_components/skeleton";
import { AdminTabs, notFoundForOthers } from "../_components";
import { LimitsForm } from "../forms";

export const metadata: Metadata = { title: "Customers with credit · Kinko" };

async function Cards() {
  const { data } = await listCards().catch(notFoundForOthers);
  if (data.length === 0) return <p className="panel p-5 text-sm text-muted">No customer has a card yet.</p>;
  return (
    <ul className="space-y-3">
      {data.map((card) => (
        <li key={card.id} className="panel p-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-bold">{card.customer_name}</p>
            <p className="text-xs text-muted">
              Card {card.status} · account {card.account_status}
            </p>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Card balance owed", money(card.debt_cents)],
              ["Card limit", money(card.limit_cents)],
              ["Overdue", money(card.overdue_cents)],
              ["Account balance", money(card.balance_cents)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-semibold text-kinko-link">Change limits</summary>
            <LimitsForm
              key={`${card.limit_cents}-${card.overdraft_limit_cents}`}
              cardId={card.id}
              options={card.allowed_limits_cents}
              cardLimit={card.limit_cents}
              overdraftLimit={card.overdraft_limit_cents}
            />
          </details>
        </li>
      ))}
    </ul>
  );
}

export default function AdminCardsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Credit</h1>
        <AdminTabs active="cards" />
      </div>
      <Suspense fallback={<CardSkeleton className="h-72" />}>
        <Cards />
      </Suspense>
    </div>
  );
}
