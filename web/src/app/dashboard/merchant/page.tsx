import type { Metadata } from "next";
import { Suspense } from "react";
import { ApiError } from "@/lib/api";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import { listCharges, type Charge, type Mode } from "@/lib/kinko";
import { formatPaymentCode } from "@/lib/payment-code";
import { CardSkeleton } from "../_components/skeleton";
import { BusinessOnly, MerchantTabs, ModeToggle, StatusBadge, TestModeNotice } from "./_components";
import { cancelChargeAction, simulateChargeAction } from "./actions";
import { ChargeForm } from "./charge-form";
import { RefundForm } from "./refund-form";

export const metadata: Metadata = { title: "Charges · Kinko" };

function displayStatus(charge: Charge) {
  if (charge.refunded) return "refunded";
  if (charge.amount_refunded_cents > 0) return "partially refunded";
  return charge.status;
}

function ChargeRow({ charge, mode }: { charge: Charge; mode: Mode }) {
  const refundable = charge.status === "paid" && !charge.refunded;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{charge.description}</p>
        <p className="text-xs text-subtle">
          {formatDate(charge.created_at)} · {formatTime(charge.created_at)}
          {charge.external_reference && <> · ref {charge.external_reference}</>}
          {charge.payer && <> · paid by {charge.payer.name}</>}
          {charge.payment_method === "credit_card" && (
            <>
              {" "}
              · Kinko credit card {charge.installments}x, fee {formatCurrency(charge.fee_cents / 100, charge.currency)}
            </>
          )}
          {charge.amount_refunded_cents > 0 && (
            <> · refunded {formatCurrency(charge.amount_refunded_cents / 100, charge.currency)}</>
          )}
        </p>
        <p className="mt-0.5 break-all font-mono text-[11px] text-subtle">{formatPaymentCode(charge.code)}</p>
        {charge.status === "pending" && (
          <a href={charge.checkout_url} target="_blank" rel="noreferrer" className="text-[11px] font-semibold text-kinko-link hover:underline">
            Open checkout page ↗
          </a>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <StatusBadge status={displayStatus(charge)} />
        <span className="text-sm font-bold tabular-nums">{formatCurrency(charge.amount_cents / 100, charge.currency)}</span>
        {charge.status === "pending" && mode === "test" && (
          <form action={simulateChargeAction.bind(null, charge.id)}>
            <button type="submit" className="btn-ghost text-xs">
              Simulate payment
            </button>
          </form>
        )}
        {charge.status === "pending" && (
          <form action={cancelChargeAction.bind(null, charge.id, mode)}>
            <button type="submit" className="btn-ghost text-xs">
              Cancel
            </button>
          </form>
        )}
        {refundable && <RefundForm charge={charge} mode={mode} />}
      </div>
    </li>
  );
}

async function Charges({ searchParams }: { searchParams: PageProps<"/dashboard/merchant">["searchParams"] }) {
  const mode: Mode = (await searchParams).mode === "test" ? "test" : "live";
  let charges: Charge[];
  try {
    charges = (await listCharges(mode)).data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) return <BusinessOnly />;
    throw err;
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <ModeToggle mode={mode} basePath="/dashboard/merchant" />
      </div>
      {mode === "test" && <TestModeNotice />}
      <div className="grid gap-6 md:grid-cols-5">
        <div className="min-w-0 md:col-span-2">
          <ChargeForm mode={mode} />
        </div>
        <div className="card min-w-0 p-5 md:col-span-3">
          <h2 className="font-bold">Recent {mode === "test" ? "test " : ""}charges</h2>
          {charges.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No charges yet. Create one, or use the API with a Kinko API key.</p>
          ) : (
            <ul className="mt-2 divide-y divide-black/5">
              {charges.map((c) => (
                <ChargeRow key={c.id} charge={c} mode={mode} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MerchantPage({ searchParams }: PageProps<"/dashboard/merchant">) {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Merchant</h1>
        <MerchantTabs active="charges" />
      </div>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Charges searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
