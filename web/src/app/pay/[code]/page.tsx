import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApiError } from "@/lib/api";
import { money, overdraftText, planLabel } from "@/lib/credit-text";
import { formatCurrency } from "@/lib/format";
import { getCheckout, getPaymentPreview, type Checkout, type PaymentPreview } from "@/lib/kinko";
import { formatPaymentCode, normalizePaymentCode } from "@/lib/payment-code";
import { safeExternalUrl } from "@/lib/redirects";
import { getToken } from "@/lib/session";
import { payCheckout, simulateCheckoutPayment } from "./actions";
import { CheckoutButton } from "./checkout-button";
import { PaymentMethods } from "./payment-methods";

export const metadata: Metadata = { title: "Checkout · Kinko", robots: { index: false } };

const DATE_TIME = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card space-y-3 p-6 text-center">
      <h1 className="text-lg font-bold">{title}</h1>
      <div className="text-sm text-muted">{children}</div>
    </div>
  );
}

function BackToMerchant({ url, merchant, primary = false }: { url: string | null; merchant: string; primary?: boolean }) {
  const href = safeExternalUrl(url);
  if (!href) return null;
  return (
    <a href={href} className={primary ? "btn-kinko w-full" : "btn-ghost w-full"}>
      {primary ? `Return to ${merchant}` : `Cancel and return to ${merchant}`}
    </a>
  );
}

function Summary({ checkout }: { checkout: Checkout }) {
  return (
    <div className="text-center">
      <p className="text-sm text-muted">Pay {checkout.merchant.name}</p>
      <p className="mt-1 text-4xl font-bold tabular-nums">{formatCurrency(checkout.amount_cents / 100, checkout.currency)}</p>
      <p className="mt-2 text-sm">{checkout.description}</p>
      {checkout.merchant.sector && <p className="text-xs capitalize text-subtle">{checkout.merchant.sector}</p>}
    </div>
  );
}

function TestModeBanner() {
  return (
    <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-900">
      TEST MODE · No real money moves. Use the button below to simulate the customer paying.
    </p>
  );
}

function blocker(p: PaymentPreview): string | null {
  if (p.payer.is_merchant) return "This is your own charge.";
  if (p.payer.account_blocked) return "Your account is blocked because of an overdue debt. Pay the debt to use it again.";
  if (!p.payer.sufficient_funds) return "You don't have enough balance or overdraft limit to pay this charge.";
  return null;
}

/** Pay from another device: the Kinko app reads the QR code or the pasted code. */
function PayInTheApp({ code }: { code: string }) {
  return (
    <details className="rounded-xl border border-black/10 p-3 text-sm">
      <summary className="cursor-pointer font-semibold">Pay with the Kinko app (QR code or payment code)</summary>
      <div className="mt-3 space-y-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- dynamic SVG from our own route */}
        <img src={`/api/qr/${code}`} alt="QR code of this payment" className="mx-auto size-44" />
        <p className="rounded-xl bg-chip px-3 py-2 font-mono text-xs break-all select-all">{formatPaymentCode(code)}</p>
        <p className="text-xs text-muted">In the app, open Pay and scan the QR code or paste the code.</p>
        <a href={`/pay/${code}`} className="btn-ghost w-full">
          I&apos;ve paid in the app
        </a>
      </div>
    </details>
  );
}

async function AccountPayment({ checkout }: { checkout: Checkout }) {
  const loginHref = `/login?next=${encodeURIComponent(`/pay/${checkout.code}`)}`;

  if (!(await getToken())) {
    return (
      <div className="space-y-3">
        <Link href={loginHref} className="btn-kinko w-full">
          Log in to pay with Kinko
        </Link>
        <p className="text-center text-xs text-subtle">
          No Kinko account?{" "}
          <Link href="/register" className="font-semibold text-kinko-link hover:underline">
            Sign up
          </Link>
          , add balance and come back to this page.
        </p>
        <PayInTheApp code={checkout.code} />
      </div>
    );
  }

  const preview = await getPaymentPreview(checkout.code);
  const reason = blocker(preview);
  const amount = formatCurrency(preview.amount_cents / 100, preview.currency);

  return (
    <div className="space-y-3">
      <dl className="divide-y divide-black/5 border-y border-black/5 text-sm">
        <div className="flex justify-between py-2">
          <dt className="text-muted">Your balance</dt>
          <dd className="font-medium tabular-nums">{money(preview.payer.balance_cents, preview.currency)}</dd>
        </div>
        {preview.payer.available_cents > Math.max(preview.payer.balance_cents, 0) && (
          <div className="flex justify-between py-2">
            <dt className="text-muted">Available with overdraft</dt>
            <dd className="font-medium tabular-nums">{money(preview.payer.available_cents, preview.currency)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-4 py-2">
          <dt className="text-muted">Debited from</dt>
          <dd className="min-w-0 break-all text-right font-mono text-xs">{preview.payer.account_uuid}</dd>
        </div>
      </dl>
      {reason && (
        <p role="status" className="rounded-xl bg-chip px-3 py-2 text-sm text-muted">
          {reason}
        </p>
      )}
      {!reason && preview.payer.overdraft_used_cents > 0 && (
        <p role="note" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>This payment uses {money(preview.payer.overdraft_used_cents, preview.currency)} of your overdraft.</strong>{" "}
          {overdraftText(preview.credit_terms)}
        </p>
      )}
      <CheckoutButton action={payCheckout.bind(null, checkout.code)} label={`Pay ${amount}`} pendingLabel="Paying…" disabled={!!reason} />
      <PayInTheApp code={checkout.code} />
    </div>
  );
}

function LivePayment({ checkout }: { checkout: Checkout }) {
  const account = <AccountPayment checkout={checkout} />;
  if (checkout.card_options.length === 0) return account;
  return (
    <PaymentMethods
      code={checkout.code}
      currency={checkout.currency}
      merchant={checkout.merchant.name}
      options={checkout.card_options}
      account={account}
    />
  );
}

async function CheckoutContent({ params }: { params: PageProps<"/pay/[code]">["params"] }) {
  const code = normalizePaymentCode((await params).code);
  if (!code) return <Message title="Invalid payment link">Check the link the merchant sent you.</Message>;

  let checkout: Checkout;
  try {
    checkout = await getCheckout(code);
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 422)) {
      return <Message title="Payment not found">This payment link is not valid. Ask the merchant for a new one.</Message>;
    }
    throw err;
  }

  const merchant = checkout.merchant.name;

  if (checkout.status === "paid") {
    return (
      <div className="card space-y-4 p-6 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-credit/12 text-2xl text-credit" aria-hidden>
          ✓
        </span>
        <h1 className="text-lg font-bold">Payment complete</h1>
        <Summary checkout={checkout} />
        {checkout.payment_method === "credit_card" && (
          <p className="text-sm text-muted">Kinko credit card, {checkout.installments}x</p>
        )}
        {checkout.paid_at && <p className="text-xs text-subtle">Paid on {DATE_TIME.format(new Date(checkout.paid_at))} UTC</p>}
        <BackToMerchant url={checkout.success_redirect_url} merchant={merchant} primary />
      </div>
    );
  }

  if (checkout.status !== "pending") {
    return (
      <div className="card space-y-4 p-6 text-center">
        <h1 className="text-lg font-bold">{checkout.status === "expired" ? "This payment has expired" : "This payment was canceled"}</h1>
        <Summary checkout={checkout} />
        <p className="text-sm text-muted">Go back to the store and start the payment again.</p>
        <BackToMerchant url={checkout.cancel_redirect_url} merchant={merchant} primary />
      </div>
    );
  }

  return (
    <div className="card space-y-5 p-6">
      {!checkout.livemode && <TestModeBanner />}
      <Summary checkout={checkout} />
      <p className="text-center text-xs text-subtle">
        Expires {DATE_TIME.format(new Date(checkout.expires_at))} UTC · {formatPaymentCode(checkout.code)}
      </p>
      {checkout.livemode ? (
        <LivePayment checkout={checkout} />
      ) : (
        <CheckoutButton
          action={simulateCheckoutPayment.bind(null, checkout.code)}
          label="Simulate successful payment"
          pendingLabel="Simulating…"
        >
          {checkout.card_options.length > 0 && (
            <div>
              <label htmlFor="installments" className="field-label">
                Payment method to simulate
              </label>
              <select id="installments" name="installments" defaultValue="" className="field">
                <option value="">Kinko account</option>
                {checkout.card_options.map((plan) => (
                  <option key={plan.installments} value={plan.installments}>
                    Kinko credit card, {planLabel(plan, checkout.currency)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </CheckoutButton>
      )}
      <BackToMerchant url={checkout.cancel_redirect_url} merchant={merchant} />
    </div>
  );
}

export default function CheckoutPage({ params }: PageProps<"/pay/[code]">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <CheckoutContent params={params} />
    </Suspense>
  );
}
