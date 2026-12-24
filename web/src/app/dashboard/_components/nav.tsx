"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import {
  CardIcon,
  ChartIcon,
  CodeIcon,
  DepositIcon,
  HomeIcon,
  QrIcon,
  StatementIcon,
  StoreIcon,
  SwapIcon,
} from "@/components/line-icons";

type NavLink = { href: string; label: string; icon: ComponentType<{ className?: string }> };

const LINKS: NavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: HomeIcon },
  { href: "/dashboard/statement", label: "Statement", icon: StatementIcon },
  { href: "/dashboard/transfer", label: "Transfer", icon: SwapIcon },
  { href: "/dashboard/pay", label: "Pay", icon: QrIcon },
  { href: "/dashboard/deposit", label: "Deposit", icon: DepositIcon },
  { href: "/dashboard/card", label: "Card & overdraft", icon: CardIcon },
];

const ADMIN_LINKS: NavLink[] = [{ href: "/dashboard/admin", label: "Credit requests", icon: ChartIcon }];

const BUSINESS_LINKS: NavLink[] = [
  { href: "/dashboard/merchant", label: "Charges", icon: StoreIcon },
  { href: "/dashboard/merchant/card", label: "Card payments", icon: CardIcon },
  { href: "/dashboard/merchant/developers", label: "API & webhooks", icon: CodeIcon },
];

function isActive(pathname: string, href: string) {
  if (href === "/dashboard" || href === "/dashboard/merchant") return pathname === href;
  return pathname.startsWith(href);
}

function Item({ link, pathname, compact }: { link: NavLink; pathname: string; compact?: boolean }) {
  const active = isActive(pathname, link.href);
  const Icon = link.icon;
  return (
    <Link
      href={link.href}
      aria-current={active ? "page" : undefined}
      className={
        compact
          ? `flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition ${
              active ? "bg-kinko text-white shadow-sm" : "text-ink-soft hover:bg-sakura-100 hover:text-kinko"
            }`
          : `group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-medium transition ${
              active ? "bg-sakura-100 text-kinko" : "text-ink-soft hover:bg-sakura hover:text-kinko"
            }`
      }
    >
      {!compact && active && <span aria-hidden className="absolute top-2 bottom-2 left-0 w-1 rounded-full bg-kinko" />}
      <Icon className={`size-5 shrink-0 ${active ? "text-kinko" : "text-[#7b7d86] group-hover:text-kinko"}`} />
      <span>{link.label}</span>
    </Link>
  );
}

type NavProps = { isBusiness?: boolean; isAdmin?: boolean };

function Heading({ children }: { children: string }) {
  return <p className="mt-5 mb-1 px-3.5 text-[11px] font-bold tracking-[0.14em] text-subtle uppercase">{children}</p>;
}

/**
 * The common links while the session loads. It doesn't read the URL, which is
 * unknown when a page with a dynamic segment is prerendered.
 */
export function NavFallback({ compact = false }: { compact?: boolean }) {
  return (
    <nav aria-label="Main" className={compact ? "flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]" : "flex flex-col gap-1"}>
      {LINKS.map((l) => (
        <Item key={l.href} link={l} pathname="" compact={compact} />
      ))}
    </nav>
  );
}

/** Desktop sidebar navigation. */
export function DashboardNav({ isBusiness = false, isAdmin = false }: NavProps) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {LINKS.map((l) => (
        <Item key={l.href} link={l} pathname={pathname} />
      ))}
      {isBusiness && (
        <>
          <Heading>Business</Heading>
          {BUSINESS_LINKS.map((l) => (
            <Item key={l.href} link={l} pathname={pathname} />
          ))}
        </>
      )}
      {isAdmin && (
        <>
          <Heading>Admin</Heading>
          {ADMIN_LINKS.map((l) => (
            <Item key={l.href} link={l} pathname={pathname} />
          ))}
        </>
      )}
    </nav>
  );
}

/** Mobile: the same links as a horizontal, scrollable pill bar. */
export function DashboardNavCompact({ isBusiness = false, isAdmin = false }: NavProps) {
  const pathname = usePathname();
  const links = [...LINKS, ...(isBusiness ? BUSINESS_LINKS : []), ...(isAdmin ? ADMIN_LINKS : [])];
  return (
    <nav aria-label="Main" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {links.map((l) => (
        <Item key={l.href} link={l} pathname={pathname} compact />
      ))}
    </nav>
  );
}
