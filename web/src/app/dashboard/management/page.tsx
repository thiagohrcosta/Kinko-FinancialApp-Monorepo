import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { money as exact } from "@/lib/credit-text";
import { getBankOverview, parsePeriod, type BankOverview } from "@/lib/staff";
import { bankInsights, compactDollars, dollars, plural, ratio, type Insight } from "@/lib/staff-text";
import { CardSkeleton } from "../_components/skeleton";
import { AgingBars, Badge, Facts, PageTitle, Panel, PeriodPills, Tile } from "../_components/staff-ui";
import { notFoundForOthers } from "../admin/_components";
import { MonthColumns } from "./charts";
import { ManagerTable } from "./manager-table";

export const metadata: Metadata = { title: "Bank overview · Kinko" };

const INSIGHT_LABELS: Record<Insight["tone"], string> = { bad: "Urgent", warning: "Attention", info: "Opportunity", good: "Good" };

function Insights({ insights }: { insights: Insight[] }) {
  return (
    <Panel title="What needs you">
      {insights.length === 0 ? (
        <p className="text-sm">Nothing stands out today.</p>
      ) : (
        <ul className="divide-y divide-black/5 text-sm">
          {insights.map((i) => (
            <li key={i.text} className="flex items-center gap-3 py-2">
              <span className="w-24 shrink-0">
                <Badge tone={i.tone === "info" ? "neutral" : i.tone}>{INSIGHT_LABELS[i.tone]}</Badge>
              </span>
              <span className="flex-1">{i.text}</span>
              {i.href && (
                <Link href={i.href} className="font-semibold text-kinko-link hover:underline">
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function CashPanel({ money }: { money: BankOverview["money"] }) {
  return (
    <Panel title="Where the cash comes from" note="Double entry, seen from outside.">
      <Facts
        rows={[
          ["What clients keep at Kinko", dollars(money.deposits_cents)],
          ["+ Kinko's own money", dollars(money.own_money_cents)],
          ["− Loans", dollars(money.loans_cents)],
          ["− Card balances", dollars(money.card_cents)],
          ["− Overdrafts in use", dollars(money.overdraft_cents)],
          ["= Cash held", <strong key="cash">{dollars(money.cash_cents)}</strong>],
          ["Ledger check", money.ledger_difference_cents === 0 ? <Badge key="ok" tone="good">Adds up to zero</Badge> : <Badge key="off" tone="bad">Off by {exact(money.ledger_difference_cents)}</Badge>],
        ]}
      />
    </Panel>
  );
}

async function Bank({ searchParams }: { searchParams: PageProps<"/dashboard/management">["searchParams"] }) {
  const bank = await getBankOverview(parsePeriod((await searchParams).days)).catch(notFoundForOthers);
  const { money, risk, growth, people, contracts } = bank;
  const months = growth.months;

  return (
    <div className="space-y-5">
      <PageTitle title="Bank overview" actions={<PeriodPills path="/dashboard/management" days={bank.days} />}>
        Balances are now; contracts, revenue and new clients are for the last {bank.days} days.
      </PageTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Cash held" value={dollars(money.cash_cents)} note="Money that is really in the bank" />
        <Tile label="Client deposits" value={dollars(money.deposits_cents)} note="What Kinko owes its clients" />
        <Tile label="Kinko's own account" value={dollars(money.own_money_cents)} note={`${dollars(growth.revenue_cents)} earned in ${bank.days} days`} />
        <Tile label="Credit outstanding" value={dollars(money.credit_cents)} note={`${ratio(money.loan_to_deposit_bps)} of the deposits`} />
        <Tile label="Overdue" value={dollars(risk.overdue_cents)} alert={risk.overdue_cents > 0} note={`${ratio(risk.overdue_bps)} of the credit · ${plural(risk.overdue_clients, "client")}`} href="/dashboard/portfolio/collections" />
        <Tile label="Contracts closed" value={String(contracts.loans + contracts.cards)} note={`${dollars(contracts.loan_volume_cents)} lent, ${dollars(contracts.card_volume_cents)} in limits`} href="/dashboard/management/team" />
        <Tile label="Clients" value={people.clients.toLocaleString("en-US")} note={`${growth.new_clients} new in ${bank.days} days`} href="/dashboard/management/clients" />
        <Tile
          label="Employees"
          value={String(people.employees)}
          note={`${plural(people.account_managers, "account manager")}, ${plural(people.general_managers, "general manager")}, ${plural(people.admins, "admin")}`}
          href="/dashboard/management/team"
        />
      </div>
      <Insights insights={bankInsights(bank)} />
      <Panel title="Account managers" note="A contract is a loan the client accepted or a card approved. It counts for whoever proposed it.">
        <ManagerTable managers={bank.managers} days={bank.days} />
      </Panel>
      <Panel title="Last 12 months">
        <div className="grid gap-8 md:grid-cols-3">
          <MonthColumns title="Client balances" note="At the end of each month" format={compactDollars} data={months.map((m) => ({ month: m.month, value: m.client_balances_cents }))} />
          <MonthColumns title="Revenue" note="Interest, fees and late charges" format={compactDollars} data={months.map((m) => ({ month: m.month, value: m.revenue_cents }))} />
          <MonthColumns title="New clients" note="Sign-ups" format={(n) => n.toLocaleString("en-US")} data={months.map((m) => ({ month: m.month, value: m.new_clients }))} />
        </div>
      </Panel>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <CashPanel money={money} />
        <Panel title="Overdue by age" note={`The ten largest clients hold ${ratio(risk.top10_deposits_bps)} of the deposits.`}>
          <AgingBars aging={risk.aging} />
        </Panel>
      </div>
    </div>
  );
}

export default function ManagementPage({ searchParams }: PageProps<"/dashboard/management">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <Bank searchParams={searchParams} />
    </Suspense>
  );
}
