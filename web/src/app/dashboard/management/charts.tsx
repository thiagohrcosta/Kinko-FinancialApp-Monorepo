import { monthLabel } from "@/lib/format";

/** One measure over twelve months: columns from zero, a tooltip per month, and the same numbers as a table. */
export function MonthColumns({ title, note, data, format }: { title: string; note: string; data: { month: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <figcaption>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-[#6b6b6b]">{note}</span>
      </figcaption>
      <div className="mt-3 text-[11px] text-[#6b6b6b]">{format(max)}</div>
      <div className="flex h-32 border-t border-b border-t-black/5 border-b-black/20">
        {data.map((d, i) => (
          <div key={d.month} tabIndex={0} aria-label={`${monthLabel(d.month)}: ${format(d.value)}`} className="group relative flex flex-1 items-end justify-center outline-none">
            <div className="w-3/5 max-w-6 rounded-t bg-[#2a78d6] group-hover:bg-[#1c5cab] group-focus:bg-[#1c5cab]" style={{ height: `${(Math.max(0, d.value) / max) * 100}%` }} />
            <div
              aria-hidden
              className={`pointer-events-none absolute top-1 z-10 hidden rounded-lg border border-black/10 bg-white px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg group-hover:block group-focus:block ${i > 5 ? "right-1/2" : "left-1/2"}`}
            >
              <span className="block text-[#6b6b6b]">{monthLabel(d.month)}</span>
              <span className="font-semibold text-ink tabular-nums">{format(d.value)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-[#6b6b6b]" aria-hidden>
        <span>{monthLabel(data[0].month)}</span>
        <span>{monthLabel(data.at(-1)!.month)}</span>
      </div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-kinko-link">Show as a table</summary>
        <table className="mt-1 w-full">
          <tbody className="divide-y divide-black/5">
            {data.map((d) => (
              <tr key={d.month}>
                <th scope="row" className="py-1 text-left font-normal">
                  {monthLabel(d.month)}
                </th>
                <td className="py-1 text-right tabular-nums">{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
