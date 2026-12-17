import type { Metadata } from "next";
import { Suspense } from "react";
import { getSessionUser } from "@/lib/session";
import { BalanceSummary } from "./_components/balance-summary";
import { HeroScene } from "./_components/hero-scene";
import { InsightsChart } from "./_components/insights-chart";
import { PaymentsPromo } from "./_components/payments-promo";
import { QuickActions } from "./_components/quick-actions";
import { RecentTransactions } from "./_components/recent-transactions";
import { CardSkeleton } from "./_components/skeleton";
import { SmartInsights } from "./_components/smart-insights";

export const metadata: Metadata = { title: "Dashboard · Kinko" };

async function Welcome() {
  const user = await getSessionUser();
  const first = user?.fullName?.split(" ")[0] ?? "there";
  return (
    <>
      <p className="text-sm font-medium tracking-wide text-kinko/80">
        おかえりなさい、{first}さん
      </p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-ink sm:text-4xl">Welcome back, {first}</h1>
      <p className="mt-2 max-w-md text-[15px] text-ink-soft">
        Your money, simple and secure — every movement recorded in your ledger.
      </p>
    </>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <div className="space-y-5">
      <HeroScene>
        <Suspense fallback={<div className="h-24 w-72 animate-pulse rounded-xl bg-white/60" />}>
          <Welcome />
        </Suspense>
      </HeroScene>

      <Suspense
        fallback={
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <CardSkeleton className="h-32" />
            <CardSkeleton className="h-32" />
            <CardSkeleton className="h-32 md:col-span-2 xl:col-span-1" />
          </div>
        }
      >
        <BalanceSummary />
      </Suspense>

      <div className="grid gap-5 xl:grid-cols-[1.75fr_1fr]">
        <section className="min-w-0">
          <Suspense fallback={<CardSkeleton className="h-[420px]" />}>
            <InsightsChart searchParams={searchParams} />
          </Suspense>
        </section>
        <section className="min-w-0">
          <Suspense fallback={<CardSkeleton className="h-[420px]" />}>
            <SmartInsights />
          </Suspense>
        </section>
      </div>

      <Suspense fallback={<CardSkeleton className="h-28" />}>
        <QuickActions />
      </Suspense>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <section className="min-w-0">
          <Suspense fallback={<CardSkeleton className="h-80" />}>
            <RecentTransactions />
          </Suspense>
        </section>
        <section className="min-w-0">
          <Suspense fallback={<CardSkeleton className="h-80" />}>
            <PaymentsPromo />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
