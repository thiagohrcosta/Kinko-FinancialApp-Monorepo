import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { day, money } from "@/lib/credit-text";
import { getPortfolio, parsePeriod, type PortfolioOverview } from "@/lib/staff";
import { dollars, plural } from "@/lib/staff-text";
import { CardSkeleton } from "../_components/skeleton";
import { Empty, PageTitle, Panel, PeriodPills, Tile } from "../_components/staff-ui";
import { notFoundForOthers } from "../admin/_components";
import { CompleteFollowUp } from "./forms";

export const metadata: Metadata = { title: "My portfolio · Kinko" };

function ClientLink({ id, children }: { id: number; children: React.ReactNode }) {
  return (
    <Link href={`/dashboard/portfolio/clients/${id}`} className="font-semibold hover:text-kinko hover:underline">
      {children}
    </Link>
  );
}

function Work({ work }: { work: PortfolioOverview["work"] }) {
  const decisions = [
    ...work.applications.map((a) => ({ key: `a${a.client_id}`, id: a.client_id, name: a.client_name, text: "asked for a card and overdraft", at: a.created_at })),
    ...work.loan_requests.map((l) => ({ key: `l${l.client_id}`, id: l.client_id, name: l.client_name, text: `asked for a loan of ${dollars(l.amount_cents)}`, at: l.created_at })),
  ];
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Panel title="Waiting for your decision">
        {decisions.length === 0 ? (
          <Empty>No requests waiting.</Empty>
        ) : (
          <ul className="divide-y divide-black/5 text-sm">
            {decisions.map((d) => (
              <li key={d.key} className="py-2.5">
                <ClientLink id={d.id}>{d.name}</ClientLink> {d.text}
                <span className="block text-xs text-[#6b6b6b]">{day(d.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Follow-ups for today" note="Promised dates that arrived or passed.">
        {work.follow_ups.length === 0 ? (
          <Empty>Nothing to follow up today.</Empty>
        ) : (
          <ul className="divide-y divide-black/5 text-sm">
            {work.follow_ups.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <ClientLink id={f.client_id}>{f.client_name}</ClientLink>
                  {f.promised_cents !== null && <> · promised {money(f.promised_cents)}</>}
                  <span className="block truncate text-xs text-[#6b6b6b]">
                    {day(f.follow_up_on)} · {f.body}
                  </span>
                </div>
                <CompleteFollowUp id={f.id} name={f.client_name} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

async function Overview({ searchParams }: { searchParams: PageProps<"/dashboard/portfolio">["searchParams"] }) {
  const p = await getPortfolio(parsePeriod((await searchParams).days)).catch(notFoundForOthers);
  const { performance, work } = p;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Clients" value={p.clients.toLocaleString("en-US")} href="/dashboard/portfolio/clients" />
        <Tile label="Deposits they keep" value={dollars(p.deposits_cents)} />
        <Tile label="Credit in use" value={dollars(p.credit_cents)} />
        <Tile label="Overdue" value={dollars(p.overdue_cents)} note={plural(p.overdue_clients, "client")} alert={p.overdue_cents > 0} href="/dashboard/portfolio/collections" />
      </div>
      <Work work={work} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Who to offer credit to" note="Clients who keep money at Kinko and have no card or loan, largest balance first.">
          {p.opportunities.length === 0 ? (
            <Empty>Every client with a balance already has a credit product.</Empty>
          ) : (
            <ul className="divide-y divide-black/5 text-sm">
              {p.opportunities.map((o) => (
                <li key={o.client_id} className="flex justify-between gap-3 py-2.5">
                  <ClientLink id={o.client_id}>{o.client_name}</ClientLink>
                  <span className="tabular-nums">{dollars(o.balance_cents)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {performance && (
          <Panel title="What I closed">
            <div className="mb-3">
              <PeriodPills path="/dashboard/portfolio" days={p.days} />
            </div>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              {[
                ["Contracts", performance.contracts, `${plural(performance.loans, "loan")}, ${plural(performance.cards, "card")}`],
                ["Lent", dollars(performance.loan_volume_cents), "in accepted loans"],
                ["Limits granted", dollars(performance.card_volume_cents), "card and overdraft"],
                ["Client contacts", performance.contacts, "calls, emails, meetings, collections"],
              ].map(([label, value, note]) => (
                <div key={label}>
                  <dt className="text-xs text-[#6b6b6b]">{label}</dt>
                  <dd className="text-lg font-bold">{value}</dd>
                  <dd className="text-xs text-[#6b6b6b]">{note}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-[#6b6b6b]">
              {plural(work.offers_waiting, "offer")} with clients · {plural(work.waiting_for_general_manager, "item")} with the general manager.
              You decide alone up to {dollars(p.authority_cents)} of total credit per client.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}

export default function PortfolioPage({ searchParams }: PageProps<"/dashboard/portfolio">) {
  return (
    <div className="space-y-5">
      <PageTitle title="My portfolio">Your clients today, and what to do next.</PageTitle>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Overview searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
