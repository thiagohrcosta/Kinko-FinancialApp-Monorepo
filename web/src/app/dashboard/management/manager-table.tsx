import Link from "next/link";
import { day } from "@/lib/credit-text";
import type { ManagerRow } from "@/lib/staff";
import { dollars, plural } from "@/lib/staff-text";
import { Badge, Empty } from "../_components/staff-ui";

/** Who is closing contracts and who isn't, best first. */
export function ManagerTable({ managers, days, action }: { managers: ManagerRow[]; days: number; action?: (manager: ManagerRow) => React.ReactNode }) {
  if (managers.length === 0) return <Empty>No account managers yet.</Empty>;
  const ranked = managers.toSorted((a, b) => b.contracts - a.contracts || b.loan_volume_cents - a.loan_volume_cents);
  const most = Math.max(1, ...managers.map((m) => m.contracts));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="text-xs text-[#6b6b6b]">
          <tr>
            <th className="py-2 font-medium">Account manager</th>
            <th className="py-2 font-medium">Contracts in {days} days</th>
            <th className="py-2 text-right font-medium">Lent</th>
            <th className="py-2 text-right font-medium">Limits granted</th>
            <th className="py-2 text-right font-medium">Contacts</th>
            <th className="py-2 text-right font-medium">Clients</th>
            <th className="py-2 text-right font-medium">Deposits</th>
            <th className="py-2 text-right font-medium">Overdue</th>
            {action && (
              <th className="py-2">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {ranked.map((m) => (
            <tr key={m.id} className="align-top">
              <td className="py-3 pr-3">
                <Link href={`/dashboard/management/clients?manager_id=${m.id}`} className="font-semibold hover:text-kinko hover:underline">
                  {m.name}
                </Link>
                <span className="block text-xs text-[#6b6b6b]">{m.last_contract_at ? `Last contract ${day(m.last_contract_at)}` : "No contracts yet"}</span>
                {m.access_blocked && <Badge tone="bad">Login blocked</Badge>}
              </td>
              <td className="py-3 pr-4">
                {m.contracts === 0 ? (
                  <Badge tone="warning">Not closing</Badge>
                ) : (
                  <span className="flex items-center gap-2">
                    <span className="w-6 text-right font-semibold tabular-nums">{m.contracts}</span>
                    <span aria-hidden className="h-2.5 w-24">
                      <span className="block h-full rounded-r bg-[#2a78d6]" style={{ width: `${(m.contracts / most) * 100}%` }} />
                    </span>
                  </span>
                )}
                {m.contracts > 0 && (
                  <span className="mt-0.5 block pl-8 text-xs text-[#6b6b6b]">
                    {plural(m.loans, "loan")}, {plural(m.cards, "card")}
                  </span>
                )}
              </td>
              <td className="py-3 text-right tabular-nums">{dollars(m.loan_volume_cents)}</td>
              <td className="py-3 text-right tabular-nums">{dollars(m.card_volume_cents)}</td>
              <td className="py-3 text-right tabular-nums">{m.contacts}</td>
              <td className="py-3 text-right tabular-nums">{m.clients}</td>
              <td className="py-3 text-right tabular-nums">{dollars(m.deposits_cents)}</td>
              <td className={`py-3 text-right tabular-nums ${m.overdue_cents > 0 ? "font-semibold text-kinko" : ""}`}>{dollars(m.overdue_cents)}</td>
              {action && <td className="py-2 pl-4">{action(m)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
