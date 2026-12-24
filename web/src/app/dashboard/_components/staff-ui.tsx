import Link from "next/link";
import type { Tone } from "@/lib/staff-text";
import type { Aging } from "@/lib/staff";
import { dollars, plural } from "@/lib/staff-text";

const TONES: Record<Tone, string> = {
  good: "bg-credit/12 text-[#0f7a37]",
  warning: "bg-amber-100 text-amber-800",
  bad: "bg-[#FFF5F5] text-kinko",
  neutral: "bg-chip text-[#666]",
};

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}

export function PageTitle({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold">{title}</h1>
        {children && <p className="mt-0.5 max-w-2xl text-sm text-[#6b6b6b]">{children}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Panel({ title, note, children, className = "" }: { title?: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`panel p-5 ${className}`}>
      {title && <h2 className="font-bold">{title}</h2>}
      {note && <p className="mt-0.5 text-xs text-[#6b6b6b]">{note}</p>}
      <div className={title ? "mt-3" : ""}>{children}</div>
    </section>
  );
}

/** One number and what it means. */
export function Tile({ label, value, note, href, alert }: { label: string; value: string; note?: string; href?: string; alert?: boolean }) {
  const body = (
    <>
      <p className="text-xs font-medium text-[#6b6b6b]">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${alert ? "text-kinko" : "text-ink"}`}>{value}</p>
      {note && <p className="mt-1 text-xs text-[#6b6b6b]">{note}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="panel panel-hover block p-4">
      {body}
    </Link>
  ) : (
    <div className="panel p-4">{body}</div>
  );
}

export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-black/5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2">
          <dt className="text-[#6b6b6b]">{label}</dt>
          <dd className="text-right font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Pills({ label, options, active }: { label: string; options: { key: string; label: string; href: string }[]; active: string }) {
  return (
    <nav aria-label={label} className="flex w-fit flex-wrap gap-1 rounded-2xl bg-chip p-0.5">
      {options.map((o) => (
        <Link
          key={o.key}
          href={o.href}
          scroll={false}
          aria-current={o.key === active ? "true" : undefined}
          className={`rounded-full px-3 py-1 text-xs font-semibold ${o.key === active ? "bg-white text-ink shadow-sm" : "text-[#6b6b6b] hover:text-ink"}`}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

export function PeriodPills({ path, days }: { path: string; days: number }) {
  const options = [30, 90, 365].map((d) => ({ key: String(d), label: d === 365 ? "1 year" : `${d} days`, href: `${path}?days=${d}` }));
  return <Pills label="Period" options={options} active={String(days)} />;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-[#6b6b6b]">{children}</p>;
}

/** Overdue money by age: older is worse, so the bars get darker. */
export function AgingBars({ aging }: { aging: Aging }) {
  const max = Math.max(1, ...aging.map((b) => b.amount_cents));
  const shades = ["#f2a0a0", "#e56b6b", "#d01c1c", "#8f0f0f"];
  return (
    <ul className="space-y-3">
      {aging.map((b, i) => (
        <li key={b.bucket} className="text-sm">
          <div className="flex justify-between gap-3">
            <span>
              {b.bucket} days <span className="text-xs text-[#6b6b6b]">· {plural(b.clients, "client")}</span>
            </span>
            <span className="font-semibold tabular-nums">{dollars(b.amount_cents)}</span>
          </div>
          <div aria-hidden className="mt-1 h-2.5">
            {b.amount_cents > 0 && (
              <div className="h-full min-w-1 rounded-r" style={{ width: `${(b.amount_cents / max) * 100}%`, background: shades[i] }} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
