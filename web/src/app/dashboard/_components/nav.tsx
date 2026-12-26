"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import {
  CardIcon,
  ChartIcon,
  ClockIcon,
  CodeIcon,
  DepositIcon,
  EyeIcon,
  HomeIcon,
  QrIcon,
  StatementIcon,
  StoreIcon,
  SwapIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/line-icons";
import type { Role } from "@/lib/session";

type NavLink = { href: string; label: string; icon: ComponentType<{ className?: string }> };

const LINKS: NavLink[] = [
  { href: "/dashboard", label: "Dashboard", icon: HomeIcon },
  { href: "/dashboard/statement", label: "Statement", icon: StatementIcon },
  { href: "/dashboard/transfer", label: "Transfer", icon: SwapIcon },
  { href: "/dashboard/pay", label: "Pay", icon: QrIcon },
  { href: "/dashboard/deposit", label: "Deposit", icon: DepositIcon },
  { href: "/dashboard/card", label: "Card & overdraft", icon: CardIcon },
  { href: "/dashboard/loans", label: "Loans", icon: WalletIcon },
];

const ACCOUNT_MANAGER_LINKS: NavLink[] = [
  { href: "/dashboard/portfolio", label: "My portfolio", icon: ChartIcon },
  { href: "/dashboard/portfolio/clients", label: "My clients", icon: UsersIcon },
  { href: "/dashboard/portfolio/collections", label: "Collections", icon: ClockIcon },
];

const GENERAL_MANAGER_LINKS: NavLink[] = [
  { href: "/dashboard/management", label: "Bank overview", icon: ChartIcon },
  { href: "/dashboard/management/approvals", label: "Approvals", icon: StatementIcon },
  { href: "/dashboard/management/team", label: "Team", icon: UsersIcon },
  { href: "/dashboard/management/clients", label: "Clients", icon: UsersIcon },
  { href: "/dashboard/portfolio/collections", label: "Collections", icon: ClockIcon },
  { href: "/dashboard/management/activity", label: "Access & activity", icon: EyeIcon },
];

const ADMIN_LINKS: NavLink[] = [{ href: "/dashboard/admin", label: "Credit requests", icon: ChartIcon }];

const BUSINESS_LINKS: NavLink[] = [
  { href: "/dashboard/merchant", label: "Charges", icon: StoreIcon },
  { href: "/dashboard/merchant/card", label: "Card payments", icon: CardIcon },
  { href: "/dashboard/merchant/developers", label: "API & webhooks", icon: CodeIcon },
];

/** Links that are also the start of another link's path. */
const EXACT = ["/dashboard", "/dashboard/merchant", "/dashboard/portfolio", "/dashboard/management"];

function isActive(pathname: string, href: string) {
  if (EXACT.includes(href)) return pathname === href;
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

type NavProps = { isBusiness?: boolean; role?: Role };

/** The employee's own section, above what every customer has. Rails checks the role again on every request. */
function staffSection(role: Role | undefined): { title: string; links: NavLink[] } | null {
  if (role === "account_manager") return { title: "Account manager", links: ACCOUNT_MANAGER_LINKS };
  if (role === "general_manager") return { title: "General manager", links: [...GENERAL_MANAGER_LINKS, ...ADMIN_LINKS] };
  if (role === "admin") return { title: "Admin", links: ADMIN_LINKS };
  return null;
}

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
export function DashboardNav({ isBusiness = false, role }: NavProps) {
  const pathname = usePathname();
  const staff = staffSection(role);
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {staff && (
        <>
          <Heading>{staff.title}</Heading>
          {staff.links.map((l) => (
            <Item key={l.href} link={l} pathname={pathname} />
          ))}
          <Heading>My account</Heading>
        </>
      )}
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
    </nav>
  );
}

/** Mobile: the same links as a horizontal, scrollable pill bar. */
export function DashboardNavCompact({ isBusiness = false, role }: NavProps) {
  const pathname = usePathname();
  const links = [...(staffSection(role)?.links ?? []), ...LINKS, ...(isBusiness ? BUSINESS_LINKS : [])];
  return (
    <nav aria-label="Main" className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {links.map((l) => (
        <Item key={l.href} link={l} pathname={pathname} compact />
      ))}
    </nav>
  );
}
