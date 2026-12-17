import Link from "next/link";
import { getInsights, type InsightRange } from "@/lib/kinko";
import { formatCurrency, formatDate } from "@/lib/format";
import { ChartIcon } from "@/components/line-icons";

const RANGES: InsightRange[] = [7, 14, 30];
const W = 640;
const H = 230;
const PAD_X = 10;
const PAD_Y = 14;

export function parseRange(value: string | string[] | undefined): InsightRange {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (RANGES as number[]).includes(n) ? (n as InsightRange) : 30;
}

function compact(value: number) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1000) return `$${(value / 1000).toFixed(1)}k`;
  return `$${Math.round(value)}`;
}

/** One decimal is sub-pixel at this viewBox: full float precision only bloats the HTML and RSC payload. */
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Smooth Catmull-Rom curve (like d3.curveCatmullRom in the app), converted to Bézier. */
function smoothPath(points: [number, number][]) {
  if (points.length === 0) return "";
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = Math.min(H - PAD_Y, p1[1] + (p2[1] - p0[1]) / 6);
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = Math.min(H - PAD_Y, p2[1] - (p3[1] - p1[1]) / 6);
    d += ` C${r1(c1x)},${r1(c1y)} ${r1(c2x)},${r1(c2y)} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** Evenly spaced indexes for the date labels under the chart. */
function labelIndexes(n: number, count: number) {
  if (n <= count) return Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: count }, (_, i) => Math.round((i * (n - 1)) / (count - 1)));
}

export async function InsightsChart({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const range = parseRange((await searchParams).range);
  const data = await getInsights(range);

  const n = data.dates.length;
  const max = Math.max(1, ...data.income, ...data.expenses) * 1.15;
  const x = (i: number) => PAD_X + (n > 1 ? (i * (W - PAD_X * 2)) / (n - 1) : 0);
  const y = (v: number) => H - PAD_Y - (v / max) * (H - PAD_Y * 2);
  const ticks = [0, 1, 2, 3, 4].map((t) => (max / 4) * t);

  const series = (values: number[]) => {
    const pts = values.map((v, i) => [r1(x(i)), r1(y(v))] as [number, number]);
    const line = smoothPath(pts);
    const area = `${line} L${r1(x(n - 1))},${H - PAD_Y} L${r1(x(0))},${H - PAD_Y} Z`;
    return { line, area, last: pts.at(-1) };
  };
  const income = series(data.income);
  const expenses = series(data.expenses);
  const totalIn = data.income.reduce((a, b) => a + b, 0);
  const totalOut = data.expenses.reduce((a, b) => a + b, 0);
  const labels = labelIndexes(n, range === 7 ? 7 : 6);

  return (
    <div className="panel animate-rise h-full p-5 sm:p-6" style={{ "--delay": "320ms" } as React.CSSProperties}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <ChartIcon className="mt-0.5 size-7 text-kinko" />
          <div>
            <h2 className="text-lg font-bold text-ink">Cash flow</h2>
            <p className="text-sm text-subtle">Income and expenses over time</p>
          </div>
        </div>
        <nav className="flex rounded-full border border-sakura-100 bg-sakura p-1" aria-label="Range">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/dashboard?range=${r}`}
              scroll={false}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                r === range ? "bg-kinko text-white shadow-[0_4px_10px_-4px_rgba(208,28,28,0.7)]" : "text-ink-soft hover:text-kinko"
              }`}
              aria-current={r === range ? "page" : undefined}
            >
              {r}D
            </Link>
          ))}
        </nav>
      </div>

      <div className="mt-5 flex gap-3">
        {/* Y axis */}
        <div className="flex h-[230px] flex-col-reverse justify-between py-2 text-right text-[11px] text-muted tabular-nums">
          {ticks.map((t) => (
            <span key={t}>{compact(t)}</span>
          ))}
        </div>

        <div className="relative h-[230px] flex-1">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <defs>
              <linearGradient id="cf-income" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#22a55a" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#22a55a" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="cf-expense" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#e3262e" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#e3262e" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((t) => (
              <line
                key={t}
                x1={0}
                x2={W}
                y1={r1(y(t))}
                y2={r1(y(t))}
                stroke={t === 0 ? "rgba(31,33,42,0.12)" : "rgba(208,28,28,0.07)"}
                strokeDasharray={t === 0 ? undefined : "4 6"}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={income.area} fill="url(#cf-income)" className="animate-fade" style={{ "--delay": "900ms" } as React.CSSProperties} />
            <path d={expenses.area} fill="url(#cf-expense)" className="animate-fade" style={{ "--delay": "1000ms" } as React.CSSProperties} />
            <path
              d={income.line}
              pathLength={1}
              fill="none"
              stroke="#22a55a"
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              className="animate-draw"
              style={{ "--delay": "400ms" } as React.CSSProperties}
            />
            <path
              d={expenses.line}
              pathLength={1}
              fill="none"
              stroke="#e3262e"
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              className="animate-draw"
              style={{ "--delay": "550ms" } as React.CSSProperties}
            />
          </svg>

          {/* End dots, positioned in % so they stay round when the SVG stretches */}
          {[
            { p: income.last, color: "#22a55a", delay: "1900ms" },
            { p: expenses.last, color: "#e3262e", delay: "2050ms" },
          ].map(
            ({ p, color, delay }) =>
              p && (
                <span
                  key={color}
                  aria-hidden
                  className="animate-fade absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
                  style={{ left: `${r1((p[0] / W) * 100)}%`, top: `${r1((p[1] / H) * 100)}%`, background: color, "--delay": delay } as React.CSSProperties}
                />
              ),
          )}

          {/* Hover columns with a per-day tooltip */}
          <div className="absolute inset-0 flex" role="list" aria-label={`Income and expenses for the last ${range} days`}>
            {data.dates.map((date, i) => (
              <div key={date} role="listitem" className="group relative flex-1">
                <div className="absolute inset-y-0 left-1/2 hidden w-px bg-kinko/25 group-hover:block" />
                <div
                  className={`pointer-events-none absolute top-0 z-10 hidden min-w-36 rounded-xl border border-sakura-100 bg-white/95 p-2.5 text-xs shadow-[0_10px_24px_-12px_rgba(31,33,42,0.35)] backdrop-blur group-hover:block ${
                    i > n / 2 ? "right-1/2 mr-2" : "left-1/2 ml-2"
                  }`}
                >
                  <p className="font-semibold text-ink">{formatDate(date)}</p>
                  <p className="mt-1 flex justify-between gap-3 text-[#22a55a]">
                    <span>Income</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(data.income[i])}</span>
                  </p>
                  <p className="flex justify-between gap-3 text-[#e3262e]">
                    <span>Expenses</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(data.expenses[i])}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* X axis */}
      <div className="relative mt-2 ml-12 h-4 text-[11px] text-muted">
        {labels.map((i) => (
          <span
            key={i}
            className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
            style={{ left: `${r1((x(i) / W) * 100)}%` }}
          >
            {formatDate(data.dates[i])}
          </span>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
        <span className="flex items-center gap-2 text-ink-soft">
          <span className="size-2.5 rounded-sm bg-[#22a55a]" /> Income
          <span className="font-semibold text-ink tabular-nums">{formatCurrency(totalIn)}</span>
        </span>
        <span className="flex items-center gap-2 text-ink-soft">
          <span className="size-2.5 rounded-sm bg-[#e3262e]" /> Expenses
          <span className="font-semibold text-ink tabular-nums">{formatCurrency(totalOut)}</span>
        </span>
      </div>
    </div>
  );
}
