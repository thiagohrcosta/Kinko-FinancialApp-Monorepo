import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCreditOverview, type CreditOverview } from "@/lib/credit";
import { day, lateInvoiceText, money, ordinal, overdraftText, type CreditTerms } from "@/lib/credit-text";
import { CardSkeleton } from "../_components/skeleton";
import { DebtNotice, InvoiceRow, Stat } from "./_components";
import { ApplyForm, CardSettingsForm } from "./forms";

export const metadata: Metadata = { title: "Card & overdraft · Kinko" };

function Terms({ terms }: { terms: CreditTerms }) {
  return (
    <section className="panel space-y-3 p-5 text-sm">
      <h2 className="font-bold">What it costs</h2>
      <p>
        <strong>Card.</strong> No interest when you pay the invoice by its due date. The store decides if installments have interest, and you
        always see the total before you authorize a purchase. {lateInvoiceText(terms)}
      </p>
      <p>
        <strong>Overdraft.</strong> {overdraftText(terms)}
      </p>
      <p className="text-muted">
        Invoices close {terms.closes_days_before_due} days before the due date. Purchases after that go to the next invoice.
      </p>
    </section>
  );
}

function Application({ overview }: { overview: CreditOverview }) {
  const { application, terms } = overview;
  if (application?.status === "pending") {
    return (
      <section className="panel space-y-2 p-5">
        <h2 className="font-bold">Your request is being analyzed</h2>
        <p className="text-sm text-muted">
          Sent on {day(application.created_at)}, with invoices due on the {ordinal(application.due_day)}. A person at Kinko decides your
          limits. The answer will appear here.
        </p>
      </section>
    );
  }
  return (
    <section className="panel space-y-4 p-5">
      <div>
        <h2 className="font-bold">Request your Kinko credit card and overdraft</h2>
        <p className="mt-1 text-sm text-muted">
          Buy in stores that accept Kinko, in up to 12 installments, without ever typing a card number.
        </p>
      </div>
      {application?.status === "declined" && (
        <p role="status" className="rounded-xl bg-chip px-3 py-2 text-sm">
          Your last request was not approved{application.decided_at && <> on {day(application.decided_at)}</>}
          {application.reason && <>: {application.reason}</>}. You can send a new one.
        </p>
      )}
      <ApplyForm dueDays={terms.due_days} />
    </section>
  );
}

function CardSection({ card, terms }: { card: NonNullable<CreditOverview["card"]>; terms: CreditTerms }) {
  const invoices = [...card.due_invoices, ...(card.current_invoice ? [card.current_invoice] : [])];
  const usedShare = card.limit_cents > 0 ? Math.min(100, Math.round((card.used_cents / card.limit_cents) * 100)) : 0;
  return (
    <>
      <section className="panel space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-bold">Kinko credit card</h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${card.status === "active" ? "bg-credit/12 text-credit" : "bg-[#FFF5F5] text-kinko"}`}
          >
            {card.status === "active" ? "Active" : "Blocked"}
          </span>
        </div>
        <dl className="grid grid-cols-3 gap-3">
          <Stat label="Available">{money(card.status === "active" ? card.available_cents : 0)}</Stat>
          <Stat label="Used">{money(card.used_cents)}</Stat>
          <Stat label="Limit">{money(card.limit_cents)}</Stat>
        </dl>
        <div role="progressbar" aria-label="Card limit used" aria-valuenow={usedShare} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-chip">
          <div className="h-full rounded-full bg-kinko" style={{ width: `${usedShare}%` }} />
        </div>
        <p className="text-xs text-muted">
          At the store, choose &ldquo;Kinko credit card&rdquo; and type your account number. Keep this app open: the purchase code and the
          authorization appear here.
        </p>
      </section>
      <section className="panel p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Invoices</h2>
          <Link href="/dashboard/card/invoices" className="text-sm font-semibold text-kinko-link hover:underline">
            See all
          </Link>
        </div>
        {invoices.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No purchases yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-black/5">
            {invoices.map((i) => (
              <InvoiceRow key={i.id} invoice={i} />
            ))}
          </ul>
        )}
      </section>
      <section className="panel space-y-4 p-5">
        <h2 className="font-bold">Card settings</h2>
        <CardSettingsForm dueDays={terms.due_days} dueDay={card.due_day} autopay={card.autopay} />
      </section>
    </>
  );
}

async function CardContent() {
  const overview = await getCreditOverview();
  const { card, overdraft, terms } = overview;
  return (
    <div className="space-y-5">
      <DebtNotice overview={overview} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">{card ? <CardSection card={card} terms={terms} /> : <Application overview={overview} />}</div>
        <div className="min-w-0 space-y-5">
          <section className="panel space-y-4 p-5">
            <h2 className="font-bold">Overdraft</h2>
            {overdraft.limit_cents === 0 && overdraft.used_cents === 0 ? (
              <p className="text-sm text-muted">Your account has no overdraft. It is part of the card request.</p>
            ) : (
              <dl className="grid grid-cols-3 gap-3">
                <Stat label="Account balance">{money(overdraft.balance_cents)}</Stat>
                <Stat label="Overdraft used">{money(overdraft.used_cents)}</Stat>
                <Stat label="Overdraft limit">{money(overdraft.limit_cents)}</Stat>
              </dl>
            )}
          </section>
          <Terms terms={terms} />
        </div>
      </div>
    </div>
  );
}

export default function CardPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-xl font-bold">Card &amp; overdraft</h1>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <CardContent />
      </Suspense>
    </div>
  );
}
