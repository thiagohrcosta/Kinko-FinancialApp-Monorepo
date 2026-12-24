import Link from "next/link";
import type { CreditOverview, Invoice, InvoiceStatus } from "@/lib/credit";
import { day, money } from "@/lib/credit-text";

const STATUS: Record<InvoiceStatus, { label: string; className: string }> = {
  open: { label: "Open", className: "bg-chip text-muted" },
  closed: { label: "To pay", className: "bg-amber-100 text-amber-800" },
  overdue: { label: "Overdue", className: "bg-[#FFF5F5] text-kinko" },
  paid: { label: "Paid", className: "bg-credit/12 text-credit" },
};

export function InvoiceBadge({ status }: { status: InvoiceStatus }) {
  const { label, className } = STATUS[status];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${className}`}>{label}</span>;
}

export function InvoiceRow({ invoice }: { invoice: Invoice }) {
  return (
    <li>
      <Link href={`/dashboard/card/invoices/${invoice.id}`} className="flex items-center justify-between gap-3 rounded-lg px-1 py-3 transition hover:bg-sakura">
        <span className="min-w-0">
          <span className="block text-sm font-semibold">Due {day(invoice.due_on)}</span>
          <span className="block text-xs text-subtle">
            {invoice.status === "open" ? `Closes ${day(invoice.closes_on)}` : `Closed ${day(invoice.closes_on)}`}
            {invoice.paid_cents > 0 && invoice.outstanding_cents > 0 && <> · {money(invoice.paid_cents)} paid</>}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-3">
          <InvoiceBadge status={invoice.status} />
          <span className="text-sm font-bold tabular-nums">{money(invoice.total_cents)}</span>
        </span>
      </Link>
    </li>
  );
}

export function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-lg font-bold tabular-nums">{children}</dd>
    </div>
  );
}

/** Says what is owed, what it costs and how to get unblocked. Nothing when all is well. */
export function DebtNotice({ overview }: { overview: CreditOverview }) {
  const { overdraft, card } = overview;
  const blocked = overdraft.account_status === "blocked";
  const overdue = card?.due_invoices.filter((i) => i.status === "overdue") ?? [];
  if (!blocked && overdraft.used_cents === 0 && overdue.length === 0 && card?.status !== "blocked") return null;

  return (
    <div role="alert" className="space-y-1 rounded-2xl border border-kinko/30 bg-[#FFF5F5] p-4 text-sm text-ink-soft">
      {blocked && (
        <p>
          <strong className="text-kinko">Your account is blocked.</strong> You can still receive deposits and transfers: they pay your
          debt first. It is released when the overdraft and the whole card balance are paid
          {card && card.used_cents + overdraft.used_cents > 0 && <> ({money(card.used_cents + overdraft.used_cents)})</>}.
        </p>
      )}
      {overdraft.used_cents > 0 && (
        <p>
          <strong>You are using {money(overdraft.used_cents)} of your overdraft.</strong>{" "}
          {overdraft.interest_starts_on && <>Interest starts on {day(overdraft.interest_starts_on)}. </>}
          {!blocked && overdraft.blocks_on && <>If it is not paid, the account is blocked on {day(overdraft.blocks_on)}.</>}
        </p>
      )}
      {overdue.length > 0 && (
        <p>
          <strong>You have {money(overdue.reduce((sum, i) => sum + i.outstanding_cents, 0))} in overdue invoices.</strong> Your card is
          blocked until you pay them, and they get interest every day.
        </p>
      )}
      <Link href="/dashboard/deposit" className="font-semibold text-kinko-link underline">
        Deposit money
      </Link>
    </div>
  );
}
