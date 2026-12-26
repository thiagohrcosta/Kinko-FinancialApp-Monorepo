import type { Metadata } from "next";
import { Suspense } from "react";
import { listClients } from "@/lib/staff";
import { ClientFilters, ClientTable, Pager, parseListParams } from "../../_components/client-list";
import { CardSkeleton } from "../../_components/skeleton";
import { PageTitle, Panel } from "../../_components/staff-ui";
import { notFoundForOthers } from "../../admin/_components";

export const metadata: Metadata = { title: "My clients · Kinko" };

const PATH = "/dashboard/portfolio/clients";

async function Clients({ searchParams }: { searchParams: PageProps<"/dashboard/portfolio/clients">["searchParams"] }) {
  const params = parseListParams(await searchParams);
  const list = await listClients(params).catch(notFoundForOthers);
  return (
    <div className="space-y-4">
      <ClientFilters path={PATH} params={params} everyone={false} />
      <Panel>
        <ClientTable rows={list.data} />
        <Pager path={PATH} params={params} total={list.total} perPage={list.per_page} />
      </Panel>
    </div>
  );
}

export default function ClientsPage({ searchParams }: PageProps<"/dashboard/portfolio/clients">) {
  return (
    <div className="space-y-5">
      <PageTitle title="My clients" />
      <Suspense fallback={<CardSkeleton className="h-96" />}>
        <Clients searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
