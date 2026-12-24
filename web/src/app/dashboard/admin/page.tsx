import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listApplications, type ApplicationStatus } from "@/lib/credit";
import { day, money } from "@/lib/credit-text";
import { CardSkeleton } from "../_components/skeleton";
import { AdminTabs, notFoundForOthers } from "./_components";

export const metadata: Metadata = { title: "Credit requests · Kinko" };

const STATUSES: ApplicationStatus[] = ["pending", "approved", "declined"];

async function Applications({ searchParams }: { searchParams: PageProps<"/dashboard/admin">["searchParams"] }) {
  const asked = (await searchParams).status;
  const status = STATUSES.find((s) => s === asked) ?? "pending";
  const { data } = await listApplications(status).catch(notFoundForOthers);

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-full bg-chip p-0.5" role="group" aria-label="Status">
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/dashboard/admin?status=${s}`}
            aria-current={s === status ? "true" : undefined}
            className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${s === status ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            {s}
          </Link>
        ))}
      </div>
      {data.length === 0 ? (
        <p className="panel p-5 text-sm text-muted">No {status} requests.</p>
      ) : (
        <ul className="panel divide-y divide-black/5 px-5 py-2">
          {data.map((a) => (
            <li key={a.id}>
              <Link href={`/dashboard/admin/applications/${a.id}`} className="flex items-center justify-between gap-4 rounded-lg px-1 py-3 hover:bg-sakura">
                <span>
                  <span className="block text-sm font-semibold">{a.applicant_name}</span>
                  <span className="block text-xs text-subtle">
                    Requested {day(a.created_at)}
                    {a.decided_at && (
                      <>
                        {" "}
                        · decided {day(a.decided_at)} by {a.decided_by}
                      </>
                    )}
                  </span>
                </span>
                <span className="text-right text-sm">
                  {a.status === "approved" && a.card_limit_cents !== null && <span className="font-bold tabular-nums">{money(a.card_limit_cents)}</span>}
                  {a.score_at_decision !== null && <span className="block text-xs text-subtle">score {a.score_at_decision}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function AdminPage({ searchParams }: PageProps<"/dashboard/admin">) {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Credit</h1>
        <AdminTabs active="applications" />
      </div>
      <Suspense fallback={<CardSkeleton className="h-72" />}>
        <Applications searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
