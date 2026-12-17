import Link from "next/link";
import type { ComponentType } from "react";
import { getTransactions, type Transaction } from "@/lib/kinko";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  ArrowRightIcon,
  CartIcon,
  ClockIcon,
  DepositIcon,
  RefundIcon,
  StoreIcon,
  SwapIcon,
  UtensilsIcon,
} from "@/components/line-icons";

/** Picks an icon from the counterparty's sector or the entry's description. */
function iconFor(tx: Transaction): ComponentType<{ className?: string }> {
  const sector = (tx.counterparty_sector ?? "").toLowerCase();
  const text = tx.description.toLowerCase();
  if (text.startsWith("refund")) return RefundIcon;
  if (/food|restaurant|café|cafe|bakery|bar/.test(sector)) return UtensilsIcon;
  if (/retail|store|shop|market/.test(sector)) return CartIcon;
  if (tx.counterparty_type === "business") return StoreIcon;
  if (/deposit|funding|card payment/.test(text)) return DepositIcon;
  return SwapIcon;
}

function subtitle(tx: Transaction) {
  const parts = [formatDate(tx.created_at)];
  if (tx.counterparty_sector) parts.push(tx.counterparty_sector);
  else if (tx.counterparty_name) parts.push(tx.entry_type === "credit" ? "Received" : "Sent");
  return parts.join(" · ");
}

export async function RecentTransactions() {
  const transactions = (await getTransactions()).slice(0, 5);

  return (
    <div className="panel animate-rise h-full p-5 sm:p-6" style={{ "--delay": "720ms" } as React.CSSProperties}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ClockIcon className="size-6 text-kinko" />
          <h2 className="text-lg font-bold text-ink">Latest transactions</h2>
        </div>
        <Link href="/dashboard/statement" className="group flex items-center gap-1 text-sm font-medium text-ink-soft hover:text-kinko">
          View all <ArrowRightIcon className="size-4 transition group-hover:translate-x-0.5" />
        </Link>
      </div>

      {transactions.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-10 text-center text-subtle">
          <ClockIcon className="size-10 text-sakura-300" />
          <p className="text-sm">No transactions this month yet.</p>
          <Link href="/dashboard/deposit" className="text-sm font-semibold text-kinko hover:underline">
            Make a deposit
          </Link>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-sakura-100">
          {transactions.map((tx) => {
            const credit = tx.entry_type === "credit";
            const Icon = iconFor(tx);
            return (
              <li key={tx.id} className="flex items-center gap-3 py-3">
                <span
                  className={`grid size-11 shrink-0 place-items-center rounded-xl ${
                    credit ? "bg-credit/10 text-credit" : "bg-sakura-100 text-kinko"
                  }`}
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{tx.description}</p>
                  <p className="truncate text-xs text-subtle">{subtitle(tx)}</p>
                </div>
                <span className={`shrink-0 text-[15px] font-bold tabular-nums ${credit ? "text-credit" : "text-debit"}`}>
                  {credit ? "+ " : "− "}
                  {formatCurrency(tx.amount_cents / 100, tx.currency || "USD")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
