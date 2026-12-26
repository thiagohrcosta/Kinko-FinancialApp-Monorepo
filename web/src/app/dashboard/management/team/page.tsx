import type { Metadata } from "next";
import { Suspense } from "react";
import { getStaff, parsePeriod } from "@/lib/staff";
import { STAFF_TITLES } from "@/lib/staff-text";
import type { Role } from "@/lib/session";
import { CardSkeleton } from "../../_components/skeleton";
import { Facts, PageTitle, Panel, PeriodPills } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";
import { DismissForm, HireForm } from "../forms";
import { ManagerTable } from "../manager-table";

export const metadata: Metadata = { title: "Team · Kinko" };

async function Team({ searchParams }: { searchParams: PageProps<"/dashboard/management/team">["searchParams"] }) {
  const { managers, others, days } = await getStaff(parsePeriod((await searchParams).days)).catch(notFoundForOthers);
  return (
    <div className="space-y-5">
      <PageTitle title="Team" actions={<PeriodPills path="/dashboard/management/team" days={days} />}>
        Who works at Kinko, and what each account manager closed.
      </PageTitle>
      <Panel title={`Account managers (${managers.length})`} note="Open a name to see their clients. Dismissing one leaves their clients without a manager.">
        <ManagerTable managers={managers} days={days} action={(m) => <DismissForm id={m.id} name={m.name} clients={m.clients} />} />
      </Panel>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Add an account manager">
          <HireForm />
        </Panel>
        <Panel title={`Others (${others.length})`} note="General managers and admins are only created on the server.">
          <Facts rows={others.map((o) => [`${o.name} · ${o.email}`, STAFF_TITLES[o.role as Role] ?? o.role])} />
        </Panel>
      </div>
    </div>
  );
}

export default function TeamPage({ searchParams }: PageProps<"/dashboard/management/team">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <Team searchParams={searchParams} />
    </Suspense>
  );
}
