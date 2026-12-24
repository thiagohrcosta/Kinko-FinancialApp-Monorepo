import Link from "next/link";
import type { Mode } from "@/lib/kinko";

/** Switches the merchant area between live and test data (?mode=test). */
export function ModeToggle({ mode, basePath }: { mode: Mode; basePath: string }) {
  const options = [
    { key: "live", href: basePath, label: "Live" },
    { key: "test", href: `${basePath}?mode=test`, label: "Test mode" },
  ] as const;
  return (
    <div className="inline-flex rounded-full bg-chip p-0.5" role="group" aria-label="Data mode">
      {options.map((o) => (
        <Link
          key={o.key}
          href={o.href}
          aria-current={o.key === mode ? "true" : undefined}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            o.key === mode ? (o.key === "test" ? "bg-amber-400 text-amber-950" : "bg-white text-ink shadow-sm") : "text-muted hover:text-ink"
          }`}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}

export function TestModeNotice() {
  return (
    <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <strong>Test mode.</strong> These charges come from test keys (<code>kinko_sk_test_…</code>) and never move real money.
      Simulate a payment to test your redirect and webhook handling.
    </p>
  );
}

export function MerchantTabs({ active }: { active: "charges" | "card" | "developers" }) {
  const tabs = [
    { key: "charges", href: "/dashboard/merchant", label: "Charges" },
    { key: "card", href: "/dashboard/merchant/card", label: "Card payments" },
    { key: "developers", href: "/dashboard/merchant/developers", label: "API keys & webhooks" },
  ] as const;
  return (
    <div className="flex flex-wrap gap-2">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm font-semibold ${t.key === active ? "bg-ink text-white" : "bg-chip text-muted hover:text-ink"}`}
        >
          {t.label}
        </Link>
      ))}
      <Link href="/developers" className="rounded-full bg-chip px-3 py-1 text-sm font-semibold text-muted hover:text-ink">
        Docs ↗
      </Link>
    </div>
  );
}

export function BusinessOnly() {
  return (
    <div className="card mx-auto max-w-xl p-6 text-sm">
      <p className="font-bold text-kinko">Business account required</p>
      <p className="mt-1 text-muted">
        The merchant area (charges, API keys and webhooks) is available to business accounts. Create a business account
        to accept payments with Kinko.
      </p>
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  paid: "bg-credit/12 text-credit",
  succeeded: "bg-credit/12 text-credit",
  canceled: "bg-chip text-muted",
  expired: "bg-chip text-muted",
  failed: "bg-[#FFF5F5] text-kinko",
  refunded: "bg-violet-100 text-violet-800",
  "partially refunded": "bg-violet-100 text-violet-800",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLES[status] ?? "bg-chip"}`}>
      {status}
    </span>
  );
}
