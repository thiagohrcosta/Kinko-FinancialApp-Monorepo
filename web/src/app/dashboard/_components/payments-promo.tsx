import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/line-icons";
import { getSessionUser } from "@/lib/session";

/** Promotes Kinko Payments (the gateway): businesses start charging, everyone can learn more. */
export async function PaymentsPromo() {
  const user = await getSessionUser();
  const business = user?.userType === "business";

  return (
    <div
      className="animate-rise group relative isolate h-full min-h-56 overflow-hidden rounded-2xl border border-sakura-100 bg-gradient-to-br from-white via-sakura to-sakura-200 p-6 shadow-[0_8px_24px_-12px_rgba(208,28,28,0.18)]"
      style={{ "--delay": "800ms" } as React.CSSProperties}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <Image src="/art/fuji.png" alt="" width={394} height={118} className="absolute right-[-30px] bottom-0 w-[420px] opacity-80" />
        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-sakura-100 to-transparent" />
        <Image
          src="/art/torii.png"
          alt=""
          width={218}
          height={163}
          className="absolute right-10 bottom-3 w-[210px] drop-shadow-[0_10px_14px_rgba(176,10,10,0.25)] transition duration-700 group-hover:-translate-y-1"
        />
        <Image src="/art/sakura-cluster.png" alt="" width={198} height={182} className="animate-sway absolute -top-6 -right-4 w-[150px] opacity-90" />
      </div>

      <div className="max-w-[60%] xl:max-w-[70%]">
        <p className="text-[11px] font-bold tracking-[0.18em] text-kinko uppercase">Kinko Payments</p>
        <h2 className="mt-1 text-2xl font-bold text-ink">
          {business ? "Charge your customers anywhere" : "Pay stores with Kinko"}
        </h2>
        <p className="mt-2 text-sm text-ink-soft">
          {business
            ? "Payment links, QR codes and a hosted checkout, with signed webhooks and test keys for your developers."
            : "Stores that accept Kinko send you a code or a checkout link: pay in one tap from your balance."}
        </p>
        <Link
          href={business ? "/dashboard/merchant" : "/dashboard/pay"}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#e8333b] to-kinko-dark px-4 py-2.5 text-sm font-semibold text-white shadow-[0_10px_20px_-10px_rgba(176,10,10,0.9)] transition hover:brightness-105"
        >
          {business ? "Create a charge" : "Pay with a code"} <ArrowRightIcon className="size-4" />
        </Link>
        {business && (
          <Link href="/developers" className="mt-3 block text-xs font-medium text-kinko-link hover:underline">
            Developer docs →
          </Link>
        )}
      </div>
    </div>
  );
}
