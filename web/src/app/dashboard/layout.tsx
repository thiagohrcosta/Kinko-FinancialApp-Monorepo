import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { LogoutIcon } from "@/components/line-icons";
import { getSessionUser } from "@/lib/session";
import { STAFF_TITLES } from "@/lib/staff-text";
import { logout } from "@/lib/session-actions";
import { CardAuthorizationPrompt } from "./_components/card-authorization";
import { NoticeProvider } from "./_components/notice";
import { DashboardNav, DashboardNavCompact, NavFallback } from "./_components/nav";

function initials(name: string | undefined) {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "K") + (parts.length > 1 ? parts.at(-1)![0] : "")).toUpperCase();
}

function Brand() {
  return (
    <Link href="/dashboard" aria-label="Kinko — dashboard" className="flex items-center gap-3">
      <Logo />
      <span className="border-l border-sakura-200 pl-3 text-xs leading-tight font-medium tracking-[0.2em] text-kinko/80">
        きんこ
      </span>
    </Link>
  );
}

/** Avatar with initials; the menu shows who is signed in and logs out. */
async function UserMenu() {
  const user = await getSessionUser();
  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full p-1 pr-2 transition hover:bg-white/80 [&::-webkit-details-marker]:hidden">
        <span className="grid size-10 place-items-center rounded-full bg-gradient-to-br from-[#e56b73] to-kinko text-sm font-bold text-white shadow-[0_4px_12px_-4px_rgba(208,28,28,0.6)]">
          {initials(user?.fullName)}
        </span>
        <svg viewBox="0 0 24 24" className="size-4 text-muted transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
        <span className="sr-only">Account menu</span>
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-sakura-100 bg-white p-2 shadow-[0_18px_40px_-18px_rgba(31,33,42,0.35)]">
        <div className="px-3 py-2">
          <p className="truncate text-sm font-semibold text-ink">{user?.fullName ?? "—"}</p>
          <p className="truncate text-xs text-subtle">{user?.email}</p>
          <span className="mt-2 inline-block rounded-full bg-sakura-100 px-2 py-0.5 text-[11px] font-semibold text-kinko capitalize">
            {STAFF_TITLES[user?.role ?? "customer"] ?? `${user?.userType ?? "individual"} account`}
          </span>
        </div>
        <form action={logout}>
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-ink-soft transition hover:bg-sakura hover:text-kinko"
          >
            <LogoutIcon className="size-4" /> Log out
          </button>
        </form>
      </div>
    </details>
  );
}

async function SideNav() {
  const user = await getSessionUser();
  return <DashboardNav isBusiness={user?.userType === "business"} role={user?.role} />;
}

async function TopNav() {
  const user = await getSessionUser();
  return <DashboardNavCompact isBusiness={user?.userType === "business"} role={user?.role} />;
}

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex min-h-full flex-1 bg-sakura">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col overflow-hidden border-r border-sakura-100 bg-gradient-to-b from-white to-sakura lg:flex">
        <div className="px-6 pt-7 pb-8">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3">
          <Suspense fallback={<NavFallback />}>
            <SideNav />
          </Suspense>
        </div>
        <form action={logout} className="relative z-10 px-3 pb-4">
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium text-ink-soft transition hover:bg-white hover:text-kinko"
          >
            <LogoutIcon className="size-5 text-[#7b7d86]" /> Log out
          </button>
        </form>
        {/* Seigaiha waves fading up from the bottom */}
        <div aria-hidden className="bg-seigaiha pointer-events-none absolute inset-x-0 bottom-0 h-56 opacity-60 [mask-image:linear-gradient(to_top,black_10%,transparent)]" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-sakura-100/70 bg-sakura/80 backdrop-blur-md lg:border-none lg:bg-transparent lg:backdrop-blur-none">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 lg:h-20 lg:px-8">
            <div className="lg:hidden">
              <Brand />
            </div>
            <div className="ml-auto">
              <Suspense fallback={<div className="size-10 animate-pulse rounded-full bg-sakura-100" />}>
                <UserMenu />
              </Suspense>
            </div>
          </div>
          <div className="px-5 pb-2 lg:hidden">
            <Suspense fallback={<NavFallback compact />}>
              <TopNav />
            </Suspense>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-5 pb-12 lg:-mt-4 lg:px-8">
          <NoticeProvider>{children}</NoticeProvider>
        </main>
      </div>
      <CardAuthorizationPrompt />
    </div>
  );
}
