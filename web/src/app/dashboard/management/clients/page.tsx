import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getStaff, listClients } from "@/lib/staff";
import { ClientFilters, ClientTable, Pager, parseListParams } from "../../_components/client-list";
import { CardSkeleton } from "../../_components/skeleton";
import { PageTitle, Panel } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";
import { AssignForm } from "../forms";

export const metadata: Metadata = { title: "Clients · Kinko" };

const PATH = "/dashboard/management/clients";

async function Clients({ searchParams }: { searchParams: PageProps<"/dashboard/management/clients">["searchParams"] }) {
  const params = parseListParams(await searchParams);
  // getStaff answers 404 to an account manager, who has their own list.
  const [staff, list] = await Promise.all([getStaff(30), listClients(params)]).catch(notFoundForOthers);
  const managers = staff.managers.map(({ id, name }) => ({ id, name }));
  const manager = managers.find((m) => String(m.id) === params.manager_id);
  return (
    <div className="space-y-4">
      <ClientFilters path={PATH} params={params} everyone />
      {manager && (
        <p className="text-sm">
          Clients of <strong>{manager.name}</strong>.{" "}
          <Link href={PATH} className="font-semibold text-kinko-link hover:underline">
            Show everyone
          </Link>
        </p>
      )}
      <Panel>
        <AssignForm managers={managers}>
          <ClientTable rows={list.data} selectable showManager />
          <Pager path={PATH} params={params} total={list.total} perPage={list.per_page} />
        </AssignForm>
      </Panel>
    </div>
  );
}

export default function ManagementClientsPage({ searchParams }: PageProps<"/dashboard/management/clients">) {
  return (
    <div className="space-y-5">
      <PageTitle title="Clients">Every client of the bank. Select clients to give them an account manager.</PageTitle>
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Clients searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
