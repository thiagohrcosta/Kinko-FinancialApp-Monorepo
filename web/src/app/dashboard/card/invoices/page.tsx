import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ApiError } from "@/lib/api";
import { listInvoices } from "@/lib/credit";
import { CardSkeleton } from "../../_components/skeleton";
import { InvoiceRow } from "../_components";

export const metadata: Metadata = { title: "Invoices · Kinko" };

async function Invoices() {
  const { data } = await listInvoices().catch((err) => {
    if (err instanceof ApiError && err.code === "no_credit_card") notFound();
    throw err;
  });
  if (data.length === 0) return <p className="panel p-5 text-sm text-muted">No invoices yet.</p>;
  return (
    <ul className="panel divide-y divide-black/5 px-5 py-2">
      {data.map((invoice) => (
        <InvoiceRow key={invoice.id} invoice={invoice} />
      ))}
    </ul>
  );
}

export default function InvoicesPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/dashboard/card" className="text-sm font-semibold text-kinko-link hover:underline">
        ← Card &amp; overdraft
      </Link>
      <h1 className="text-xl font-bold">Invoices</h1>
      <Suspense fallback={<CardSkeleton className="h-72" />}>
        <Invoices />
      </Suspense>
    </div>
  );
}
