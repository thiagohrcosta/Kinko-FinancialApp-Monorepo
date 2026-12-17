import Link from "next/link";
import type { ReactNode } from "react";
import { getBalance, getTransactions } from "@/lib/kinko";
import { formatCurrency } from "@/lib/format";
import { BulbIcon, ChevronRightIcon, SparkleIcon, TrendDownIcon, TrendUpIcon } from "@/components/line-icons";

type Insight = { tone: "good" | "bad" | "tip"; title: string; detail: string; href: string };

const TONE: Record<Insight["tone"], { tile: string; icon: ReactNode }> = {
  good: { tile: "bg-credit/10 text-credit", icon: <TrendUpIcon className="size-5" /> },
  bad: { tile: "bg-debit/10 text-debit", icon: <TrendDownIcon className="size-5" /> },
  tip: { tile: "bg-amber-100 text-amber-500", icon: <BulbIcon className="size-5" /> },
};

/**
 * Insights computed from the account's own ledger: the 30-day totals the balance
 * endpoint returns and this month's statement. Nothing is estimated or invented.
 */
async function buildInsights(): Promise<Insight[]> {
  const [{ income, expenses }, transactions] = await Promise.all([getBalance(), getTransactions()]);
  const insights: Insight[] = [];
  const net = income - expenses;

  if (income > 0 || expenses > 0) {
    insights.push({
      tone: net >= 0 ? "good" : "bad",
      title: net >= 0 ? `You kept ${formatCurrency(net)}` : `You spent ${formatCurrency(-net)} more than you received`,
      detail: `${formatCurrency(income)} in, ${formatCurrency(expenses)} out in the last 30 days.`,
      href: "/dashboard/statement",
    });
  }

  if (income > 0 && expenses > 0) {
    const share = Math.round((expenses / income) * 100);
    insights.push({
      tone: share <= 50 ? "good" : "bad",
      title: `Spending is ${share}% of your income`,
      detail: share <= 50 ? "Healthy: less than half of what came in went out." : "More than half of what came in went out.",
      href: "/dashboard/statement",
    });
  }

  // Largest debit in one pass (no filtered copy, no sort).
  let biggest: (typeof transactions)[number] | undefined;
  for (const t of transactions) {
    if (t.entry_type === "debit" && (!biggest || t.amount_cents > biggest.amount_cents)) biggest = t;
  }
  if (biggest) {
    insights.push({
      tone: "tip",
      title: `Largest expense: ${formatCurrency(biggest.amount_cents / 100, biggest.currency || "USD")}`,
      detail: biggest.description,
      href: "/dashboard/statement",
    });
  }

  if (insights.length === 0) {
    insights.push({
      tone: "tip",
      title: "Add money to get started",
      detail: "Deposit with a card, then transfer or pay with a code.",
      href: "/dashboard/deposit",
    });
  }

  return insights.slice(0, 3);
}

export async function SmartInsights() {
  const insights = await buildInsights();
  return (
    <div className="panel animate-rise h-full p-5 sm:p-6" style={{ "--delay": "400ms" } as React.CSSProperties}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <SparkleIcon className="mt-0.5 size-7 text-kinko" />
          <div>
            <h2 className="text-lg font-bold text-ink">Insights</h2>
            <p className="text-sm text-subtle">Computed from your ledger</p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 rounded-full bg-sakura-100 px-2.5 py-1 text-[11px] font-bold tracking-wide text-kinko uppercase">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-kinko opacity-60 motion-reduce:hidden" />
            <span className="relative inline-flex size-1.5 rounded-full bg-kinko" />
          </span>
          Live
        </span>
      </div>

      <ul className="mt-4 divide-y divide-sakura-100">
        {insights.map((it) => (
          <li key={it.title}>
            <Link href={it.href} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition hover:bg-sakura">
              <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${TONE[it.tone].tile}`}>{TONE[it.tone].icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">{it.title}</span>
                <span className="block truncate text-sm text-subtle">{it.detail}</span>
              </span>
              <ChevronRightIcon className="size-5 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-kinko" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
