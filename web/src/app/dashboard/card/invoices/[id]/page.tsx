import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ApiError } from "@/lib/api";
import { getCreditOverview, getInvoice, type InvoicePayment } from "@/lib/credit";
import { day, money } from "@/lib/credit-text";
import { CardSkeleton } from "../../../_components/skeleton";
import { InvoiceBadge, Stat } from "../../_components";
import { PayInvoiceForm } from "../../forms";

export const metadata: Metadata = { title: "Invoice · Kinko" };

const PAYMENT_SOURCE: Record<InvoicePayment["source"], string> = {
  manual: "Payment",
  autopay: "Automatic payment",
  settlement: "Paid from money you received",
};

async function InvoiceDetail({ params }: { params: PageProps<"/dashboard/card/invoices/[id]">["params"] }) {
  const { id } = await params;
  const [invoice, { overdraft, terms }] = await Promise.all([getInvoice(id), getCreditOverview()]).catch((err) => {
    if (err instanceof ApiError && (err.status === 404 || err.code === "no_credit_card")) notFound();
    throw err;
  });

  return (
    <div className="space-y-5">
      <section className="panel space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Invoice due {day(invoice.due_on)}</h1>
          <InvoiceBadge status={invoice.status} />
        </div>
        <dl className="grid grid-cols-3 gap-3">
          <Stat label="Total">{money(invoice.total_cents)}</Stat>
          <Stat label="Paid">{money(invoice.paid_cents)}</Stat>
          <Stat label="Left to pay">{money(invoice.outstanding_cents)}</Stat>
        </dl>
        {invoice.charges_cents > 0 && (
          <p className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
            Includes {money(invoice.charges_cents)} of late fee and interest.
          </p>
        )}
        <p className="text-xs text-muted">
          {invoice.status === "open" ? "Closes" : "Closed"} on {day(invoice.closes_on)}
        </p>
      </section>

      {invoice.outstanding_cents > 0 && (
        <section className="panel p-5">
          <PayInvoiceForm
            invoiceId={invoice.id}
            outstandingCents={invoice.outstanding_cents}
            overdraft={{ balanceCents: overdraft.balance_cents, availableCents: overdraft.available_cents, terms }}
          />
        </section>
      )}

      <section className="panel p-5">
        <h2 className="font-bold">Entries</h2>
        <ul className="mt-2 divide-y divide-black/5">
          {invoice.lines.map((line) => (
            <li key={line.id} className="flex items-start justify-between gap-4 py-3 text-sm">
              <span className="min-w-0">
                <span className="block font-semibold">{line.description}</span>
                <span className="block text-xs text-subtle">
                  {day(line.created_at)}
                  {line.installments && line.installments > 1 && <> · installment {line.installment_number} of {line.installments}</>}
                </span>
              </span>
              <span className={`shrink-0 font-bold tabular-nums ${line.amount_cents < 0 ? "text-credit" : ""}`}>{money(line.amount_cents)}</span>
            </li>
          ))}
          {invoice.payments.map((payment) => (
            <li key={`payment-${payment.id}`} className="flex items-start justify-between gap-4 py-3 text-sm">
              <span>
                <span className="block font-semibold">{PAYMENT_SOURCE[payment.source]}</span>
                <span className="block text-xs text-subtle">{day(payment.created_at)}</span>
              </span>
              <span className="font-bold text-credit tabular-nums">{money(-payment.amount_cents)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export default function InvoicePage({ params }: PageProps<"/dashboard/card/invoices/[id]">) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/dashboard/card" className="text-sm font-semibold text-kinko-link hover:underline">
        ← Card &amp; overdraft
      </Link>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <InvoiceDetail params={params} />
      </Suspense>
    </div>
  );
}
