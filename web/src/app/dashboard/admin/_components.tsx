import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api";

const TABS = [
  { key: "applications", href: "/dashboard/admin", label: "Credit requests" },
  { key: "cards", href: "/dashboard/admin/cards", label: "Customers with credit" },
] as const;

export function AdminTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`rounded-full px-3 py-1 text-sm font-semibold ${t.key === active ? "bg-ink text-white" : "bg-chip text-muted hover:text-ink"}`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

/** Rails answers 404 to anyone who isn't an admin: show the same as a page that doesn't exist. */
export function notFoundForOthers(err: unknown): never {
  if (err instanceof ApiError && err.status === 404) notFound();
  throw err;
}
