import Link from "next/link";
import type { ClientRow } from "@/lib/staff";
import { dollars, plural } from "@/lib/staff-text";
import { Badge, Empty, Pills } from "./staff-ui";

export type ListParams = { q: string; filter: string; page: number; manager_id: string };

const FILTERS = { all: "All", overdue: "Overdue", no_card: "No card", blocked: "Login blocked", unassigned: "No manager" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function parseListParams(raw: Record<string, string | string[] | undefined>): ListParams {
  const filter = first(raw.filter);
  return { q: first(raw.q), filter: Object.hasOwn(FILTERS, filter) ? filter : "all", page: Math.max(1, Number(first(raw.page)) || 1), manager_id: first(raw.manager_id) };
}

function href(path: string, params: ListParams, change: Partial<ListParams>) {
  const next = { ...params, page: 1, ...change };
  const set = Object.entries(next).filter(([key, value]) => value && !(key === "page" && value === 1) && !(key === "filter" && value === "all"));
  return `${path}?${new URLSearchParams(set.map(([key, value]) => [key, String(value)]))}`;
}

export function ClientFilters({ path, params, everyone }: { path: string; params: ListParams; everyone: boolean }) {
  const filters = Object.entries(FILTERS).filter(([key]) => everyone || key !== "unassigned");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <form action={path} role="search" className="flex min-w-60 flex-1 gap-2">
        {params.filter !== "all" && <input type="hidden" name="filter" value={params.filter} />}
        {params.manager_id && <input type="hidden" name="manager_id" value={params.manager_id} />}
        <label htmlFor="q" className="sr-only">
          Name or email
        </label>
        <input id="q" name="q" type="search" key={params.q} defaultValue={params.q} placeholder="Name or email" className="field" />
        <button type="submit" className="btn-outline">
          Search
        </button>
      </form>
      <Pills label="Filter" active={params.filter} options={filters.map(([key, label]) => ({ key, label, href: href(path, params, { filter: key }) }))} />
    </div>
  );
}

/** selectable: a checkbox per client (inside the assignment form). */
export function ClientTable({ rows, selectable = false, showManager = false }: { rows: ClientRow[]; selectable?: boolean; showManager?: boolean }) {
  if (rows.length === 0) return <Empty>No clients here.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-[#6b6b6b]">
          <tr>
            {selectable && (
              <th className="w-8 py-2">
                <span className="sr-only">Select</span>
              </th>
            )}
            <th className="py-2 font-medium">Client</th>
            {showManager && <th className="py-2 font-medium">Account manager</th>}
            <th className="py-2 text-right font-medium">Balance</th>
            <th className="py-2 text-right font-medium">Credit in use</th>
            <th className="py-2 text-right font-medium">Overdue</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {rows.map((c) => (
            <tr key={c.id} className="hover:bg-sakura">
              {selectable && (
                <td>
                  <input type="checkbox" name="client_ids" value={c.id} aria-label={`Select ${c.name}`} className="size-4 accent-[#d01c1c]" />
                </td>
              )}
              <td className="py-2.5 pr-3">
                <Link href={`/dashboard/portfolio/clients/${c.id}`} className="font-semibold hover:text-kinko hover:underline">
                  {c.name}
                </Link>
                <span className="ml-2 space-x-1">
                  {c.user_type === "business" && <Badge tone="neutral">Business</Badge>}
                  {c.access_blocked && <Badge tone="bad">Login blocked</Badge>}
                </span>
              </td>
              {showManager && <td className="py-2.5 pr-3">{c.manager?.name ?? <span className="text-[#6b6b6b]">None</span>}</td>}
              <td className="py-2.5 text-right tabular-nums">{dollars(c.balance_cents)}</td>
              <td className="py-2.5 text-right tabular-nums">{dollars(c.credit_cents)}</td>
              <td className="py-2.5 text-right tabular-nums">
                {c.overdue_cents > 0 ? (
                  <span className="font-semibold text-kinko">
                    {dollars(c.overdue_cents)} <span className="text-xs font-normal">· {plural(c.days_late, "day")}</span>
                  </span>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ path, params, total, perPage }: { path: string; params: ListParams; total: number; perPage: number }) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-[#6b6b6b]">
      <span>
        {plural(total, "client")}
        {pages > 1 && ` · page ${params.page} of ${pages}`}
      </span>
      <span className="flex gap-3">
        {params.page > 1 && (
          <Link className="font-semibold text-kinko-link hover:underline" href={href(path, params, { page: params.page - 1 })}>
            Previous
          </Link>
        )}
        {params.page < pages && (
          <Link className="font-semibold text-kinko-link hover:underline" href={href(path, params, { page: params.page + 1 })}>
            Next
          </Link>
        )}
      </span>
    </div>
  );
}
