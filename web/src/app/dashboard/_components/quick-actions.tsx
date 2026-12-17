import Link from "next/link";
import type { ComponentType } from "react";
import { getSessionUser } from "@/lib/session";
import { CodeIcon, DepositIcon, QrIcon, StatementIcon, StoreIcon, SwapIcon } from "@/components/line-icons";

type Action = { href: string; label: string; hint: string; icon: ComponentType<{ className?: string }> };

const ACTIONS: Action[] = [
  { href: "/dashboard/transfer", label: "Transfer", hint: "Send to any Kinko account", icon: SwapIcon },
  { href: "/dashboard/pay", label: "Pay", hint: "Payment code or QR", icon: QrIcon },
  { href: "/dashboard/deposit", label: "Deposit", hint: "Add money with a card", icon: DepositIcon },
  { href: "/dashboard/statement", label: "Statement", hint: "Every entry, by month", icon: StatementIcon },
];

const BUSINESS_ACTIONS: Action[] = [
  { href: "/dashboard/merchant", label: "Charge", hint: "Create a payment request", icon: StoreIcon },
  { href: "/dashboard/merchant/developers", label: "API keys", hint: "Integrate Kinko Payments", icon: CodeIcon },
];

/** Shortcuts to the features that exist; business accounts also get charging and the API. */
export async function QuickActions() {
  const user = await getSessionUser();
  const actions = user?.userType === "business" ? [...ACTIONS, ...BUSINESS_ACTIONS] : ACTIONS;

  return (
    <nav
      aria-label="Quick actions"
      className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${actions.length > 4 ? "xl:grid-cols-6" : "lg:grid-cols-4"}`}
    >
      {actions.map(({ href, label, hint, icon: Icon }, i) => {
        const primary = i === 0;
        return (
          <Link
            key={href}
            href={href}
            title={hint}
            className={`animate-rise group relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl px-3 py-4 text-center transition duration-300 hover:-translate-y-0.5 ${
              primary
                ? "bg-gradient-to-br from-[#e8333b] to-kinko-dark text-white shadow-[0_14px_28px_-14px_rgba(176,10,10,0.9)]"
                : "panel text-ink hover:border-sakura-200 hover:shadow-[0_18px_36px_-18px_rgba(208,28,28,0.35)]"
            }`}
            style={{ "--delay": `${480 + i * 60}ms` } as React.CSSProperties}
          >
            {primary && <span aria-hidden className="bg-seigaiha-light absolute inset-0 opacity-40" />}
            <Icon className={`relative size-7 transition duration-300 group-hover:scale-110 ${primary ? "text-white" : "text-kinko"}`} />
            <span className="relative text-[15px] font-semibold">{label}</span>
            <span className={`relative hidden text-xs sm:block ${primary ? "text-white/80" : "text-subtle"}`}>{hint}</span>
          </Link>
        );
      })}
    </nav>
  );
}
