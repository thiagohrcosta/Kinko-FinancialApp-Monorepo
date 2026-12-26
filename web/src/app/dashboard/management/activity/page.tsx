import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { day } from "@/lib/credit-text";
import { formatTime } from "@/lib/format";
import { getActivity, listBlockedLogins } from "@/lib/staff";
import { actionText } from "@/lib/staff-text";
import { CardSkeleton } from "../../_components/skeleton";
import { Empty, PageTitle, Panel, Pills } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";
import { UnblockAccessForm } from "../forms";

export const metadata: Metadata = { title: "Access & activity · Kinko" };

const PATH = "/dashboard/management/activity";

async function BlockedLogins() {
  const { data } = await listBlockedLogins().catch(notFoundForOthers);
  return (
    <Panel title={`Blocked logins (${data.length})`} note="These people can't log in. Their bank accounts are untouched.">
      {data.length === 0 && <Empty>Nobody is blocked.</Empty>}
      <ul className="divide-y divide-black/5 text-sm">
        {data.map((u) => (
          <li key={u.id} className="space-y-2 py-3">
            <p>
              <strong>{u.name}</strong> since {day(u.blocked_at!)}: “{u.reason}”
            </p>
            <details>
              <summary className="cursor-pointer font-semibold text-kinko-link">Unblock</summary>
              <div className="mt-2">
                <UnblockAccessForm userId={u.id} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

async function Activity({ searchParams }: { searchParams: PageProps<"/dashboard/management/activity">["searchParams"] }) {
  const params = await searchParams;
  const views = params.views === "true";
  const before = typeof params.before === "string" ? params.before : undefined;
  const { data, next_before: older } = await getActivity({ views: String(views), before }).catch(notFoundForOthers);
  return (
    <Panel title="What employees did">
      <Pills
        label="Show"
        active={views ? "all" : "changes"}
        options={[
          { key: "changes", label: "Changes", href: PATH },
          { key: "all", label: "Changes and views", href: `${PATH}?views=true` },
        ]}
      />
      {data.length === 0 && (
        <div className="mt-3">
          <Empty>Nothing yet.</Empty>
        </div>
      )}
      <ul className="mt-2 divide-y divide-black/5 text-sm">
        {data.map((e) => (
          <li key={e.id} className="py-2.5">
            <strong>{e.actor}</strong> {actionText(e.action)}
            {e.about && (
              <>
                {" · "}
                {e.about.client ? (
                  <Link href={`/dashboard/portfolio/clients/${e.about.id}`} className="font-semibold hover:text-kinko hover:underline">
                    {e.about.name}
                  </Link>
                ) : (
                  <span className="font-semibold">{e.about.name}</span>
                )}
              </>
            )}
            <span className="block text-xs text-[#6b6b6b]">
              {day(e.at)}, {formatTime(e.at)} UTC{e.reason && ` · “${e.reason}”`}
            </span>
          </li>
        ))}
      </ul>
      {older && (
        <Link href={`${PATH}?${views ? "views=true&" : ""}before=${older}`} className="mt-3 inline-block text-sm font-semibold text-kinko-link hover:underline">
          Older
        </Link>
      )}
    </Panel>
  );
}

export default function ActivityPage({ searchParams }: PageProps<"/dashboard/management/activity">) {
  return (
    <div className="space-y-5">
      <PageTitle title="Access & activity">Blocked logins, and a permanent record of what every employee saw and changed.</PageTitle>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Suspense fallback={<CardSkeleton className="h-72" />}>
          <Activity searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<CardSkeleton className="h-40" />}>
          <BlockedLogins />
        </Suspense>
      </div>
    </div>
  );
}
