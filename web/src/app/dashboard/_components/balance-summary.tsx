import Image from "next/image";
import Link from "next/link";
import { getCreditOverview } from "@/lib/credit";
import { getBalance } from "@/lib/kinko";
import { money } from "@/lib/credit-text";
import { formatCurrency } from "@/lib/format";
import { CopyButton } from "@/components/copy-button";
import { CardIcon, ChevronRightIcon, TrendDownIcon, TrendUpIcon, WalletIcon } from "@/components/line-icons";
import { AnimatedAmount, HideAmountsToggle } from "./animated-amount";

function IconTile({ children }: { children: React.ReactNode }) {
  return (
    <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sakura-100 to-sakura-200/70 text-kinko shadow-[inset_0_0_0_1px_rgba(255,255,255,0.6)]">
      {children}
    </span>
  );
}

/** The three cards under the hero: balance, spending and the Kinko account card. */
export async function BalanceSummary() {
  const [{ account_uuid, income, expenses, status, balance_cents, overdraft_limit_cents, overdraft_used_cents, available_cents }, { card }] = await Promise.all([
    getBalance(),
    getCreditOverview(),
  ]);
  const spentShare = income > 0 ? Math.round((expenses / income) * 100) : null;

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.05fr]">
      {(status === "blocked" || overdraft_used_cents > 0) && (
        <Link
          href="/dashboard/card"
          role="alert"
          className="rounded-2xl border border-kinko/30 bg-[#FFF5F5] p-4 text-sm text-ink-soft md:col-span-2 xl:col-span-3"
        >
          <strong className="text-kinko">
            {status === "blocked" ? "Your account is blocked because of an overdue debt." : `You are using ${money(overdraft_used_cents)} of your overdraft.`}
          </strong>{" "}
          {status === "blocked" ? "Money you receive pays the debt first." : "Money you receive pays it first."}{" "}
          <span className="font-semibold underline">See what you owe and the dates</span>
        </Link>
      )}
      {/* Balance */}
      <div className="panel panel-hover animate-rise flex items-center gap-5 p-5" style={{ "--delay": "80ms" } as React.CSSProperties}>
        <IconTile>
          <WalletIcon className="size-7" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink-soft">{overdraft_limit_cents > 0 ? "Balance" : "Available balance"}</p>
            <HideAmountsToggle />
          </div>
          <AnimatedAmount
            value={balance_cents / 100}
            className={`block text-[28px] leading-tight font-bold ${balance_cents < 0 ? "text-debit" : "text-ink"}`}
          />
          {overdraft_limit_cents > 0 && (
            <p className="text-xs text-muted">
              <AnimatedAmount value={available_cents / 100} /> available with overdraft
            </p>
          )}
          <p className="mt-1 flex items-center gap-1 text-sm text-credit">
            <TrendUpIcon className="size-4" />
            <span className="font-semibold">{formatCurrency(income)}</span>
            <span className="text-subtle">received · last 30 days</span>
          </p>
        </div>
      </div>

      {/* Spending */}
      <Link
        href="/dashboard/statement"
        className="panel panel-hover animate-rise group flex items-center gap-5 p-5"
        style={{ "--delay": "160ms" } as React.CSSProperties}
      >
        <IconTile>
          <CardIcon className="size-7" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink-soft">Total spent</p>
            <ChevronRightIcon className="size-5 text-subtle transition group-hover:translate-x-0.5 group-hover:text-kinko" />
          </div>
          <AnimatedAmount value={expenses} className="block text-[28px] leading-tight font-bold text-ink" />
          <p className="mt-1 flex items-center gap-1 text-sm text-debit">
            <TrendDownIcon className="size-4" />
            <span className="font-semibold">{spentShare === null ? "Last 30 days" : `${spentShare}% of income`}</span>
            {spentShare !== null && <span className="text-subtle">· last 30 days</span>}
          </p>
        </div>
      </Link>

      {/* Kinko account card */}
      <div
        className="animate-rise relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#ef3b43] via-kinko to-[#8f0a0a] p-5 text-white shadow-[0_18px_36px_-18px_rgba(176,10,10,0.75)] md:col-span-2 xl:col-span-1"
        style={{ "--delay": "240ms" } as React.CSSProperties}
      >
        <div aria-hidden className="bg-seigaiha-light absolute inset-0 opacity-70 [mask-image:linear-gradient(115deg,transparent_25%,black_80%)]" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-sheen" />
        <Image
          src="/art/sakura-sprig.png"
          alt=""
          width={101}
          height={128}
          aria-hidden
          className="pointer-events-none absolute -right-3 -bottom-6 w-24 opacity-35 mix-blend-screen"
        />

        <div className="relative flex items-start justify-between">
          <div className="flex items-center gap-2">
            <Image src="/kinko-mark.png" alt="" width={28} height={28} className="rounded-md bg-white p-0.5" />
            <span className="text-sm font-bold tracking-[0.18em]">KINKO</span>
          </div>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide backdrop-blur-sm">
            Account
          </span>
        </div>

        <div className="relative mt-6 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-white/70 uppercase">Account number</p>
            <p className="mt-1 font-mono text-lg tracking-widest" title={account_uuid}>
              •••• {account_uuid.slice(-4).toUpperCase()}
            </p>
          </div>
          <CopyButton value={account_uuid} label="Copy number" />
        </div>
      </div>

      {/* The card's limit is credit, not money in the account: always shown apart from the balance. */}
      {card && (
        <Link href="/dashboard/card" className="panel panel-hover flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm md:col-span-2 xl:col-span-3">
          <span className="font-semibold">Kinko credit card</span>
          <span className="text-muted">
            {card.status === "blocked" ? (
              <span className="font-semibold text-kinko">Blocked</span>
            ) : (
              <>
                <AnimatedAmount value={card.available_cents / 100} className="font-semibold text-ink" /> available of {money(card.limit_cents)}
              </>
            )}
          </span>
        </Link>
      )}
    </div>
  );
}
