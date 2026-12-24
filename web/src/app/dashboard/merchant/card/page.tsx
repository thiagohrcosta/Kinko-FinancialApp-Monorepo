import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApiError } from "@/lib/api";
import { percent } from "@/lib/credit-text";
import { getCardSettings } from "@/lib/kinko";
import { CardSkeleton } from "../../_components/skeleton";
import { BusinessOnly, MerchantTabs } from "../_components";
import { CardSettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Card payments · Kinko" };

async function Settings() {
  const settings = await getCardSettings().catch((err) => {
    if (err instanceof ApiError && err.status === 403) return null;
    throw err;
  });
  if (!settings) return <BusinessOnly />;

  const fee = percent(settings.fee_bps);
  return (
    <div className="grid items-start gap-6 md:grid-cols-5">
      <section className="card p-5 md:col-span-3">
        <CardSettingsForm settings={settings} />
      </section>
      <section className="card space-y-3 p-5 text-sm md:col-span-2">
        <h2 className="font-bold">How you get paid</h2>
        <p>
          You receive the whole sale at once, even in 12 installments, minus a <strong>{fee} fee</strong>. On a $100.00 sale you receive $
          {(100 - settings.fee_bps / 100).toFixed(2)} right away.
        </p>
        <p>Kinko collects the installments and takes the risk if the customer doesn&apos;t pay.</p>
        <p>If you choose installments with interest, the customer pays the interest to Kinko. What you receive doesn&apos;t change.</p>
        <p className="text-muted">On a refund you return the price of the sale; the {fee} fee is not returned.</p>
        <Link href="/developers#card" className="font-semibold text-kinko-link hover:underline">
          How it works in the API →
        </Link>
      </section>
    </div>
  );
}

export default function MerchantCardPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Merchant</h1>
        <MerchantTabs active="card" />
      </div>
      <Suspense fallback={<CardSkeleton className="h-72" />}>
        <Settings />
      </Suspense>
    </div>
  );
}
