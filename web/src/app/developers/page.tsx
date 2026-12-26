import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Developers · Kinko",
  description: "Accept Kinko as a payment method: hosted checkout, credit card in installments, API keys, webhooks, refunds and test mode.",
};

// Public URL of the Rails API, as a merchant's server reaches it (not the compose-internal one).
const API = (process.env.KINKO_PUBLIC_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

const SECTIONS = [
  ["quickstart", "Quickstart"],
  ["flow", "How a payment works"],
  ["auth", "Authentication"],
  ["charges", "Charges"],
  ["checkout", "Hosted checkout"],
  ["card", "Credit card & installments"],
  ["webhooks", "Webhooks"],
  ["idempotency", "Idempotency"],
  ["testing", "Test mode"],
  ["refunds", "Refunds"],
  ["errors", "Errors"],
  ["live", "Going live"],
  ["changelog", "Changelog"],
] as const;

function Code({ children, title }: { children: string; title?: string }) {
  return (
    <figure className="overflow-hidden rounded-xl bg-[#1f212a] text-[13px] text-[#e6e6e6]">
      {title && <figcaption className="border-b border-white/10 px-4 py-2 text-xs font-semibold text-white/60">{title}</figcaption>}
      <pre className="overflow-x-auto p-4 leading-relaxed">
        <code>{children.trim()}</code>
      </pre>
    </figure>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

function C({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-chip px-1 py-0.5 text-[0.9em]">{children}</code>;
}

const ERROR_CODES: [string, number, string][] = [
  ["parameter_missing", 400, "A required parameter is missing (param names it)"],
  ["parameter_invalid", 422, "A parameter has an invalid value (param names it)"],
  ["validation_failed", 422, "The object is invalid; details lists every message"],
  ["authentication_required", 401, "No Authorization header"],
  ["invalid_api_key", 401, "Unknown or revoked API key"],
  ["access_blocked", 403, "Kinko blocked the login that owns this key or session"],
  ["business_account_required", 403, "Only business accounts can use the merchant API"],
  ["session_required", 403, "Dashboard-only endpoint called with an API key"],
  ["resource_missing", 404, "Not found, another merchant's, or the other mode's"],
  ["idempotency_conflict", 409, "Idempotency-Key reused with different parameters"],
  ["already_paid", 409, "The charge was already paid by someone else"],
  ["expired / canceled", 422, "The charge can no longer be paid"],
  ["not_cancelable", 422, "Only pending charges can be canceled"],
  ["live_mode_charge", 422, "Only test charges can be simulated"],
  ["card_not_accepted", 422, "Simulating a card payment on a charge that doesn't accept the card"],
  ["invalid_installments", 422, "More installments than the charge accepts"],
  ["not_refundable", 422, "Only paid charges can be refunded"],
  ["refund_exceeds_amount", 422, "More than what is left to refund"],
  ["insufficient_funds_for_refund", 422, "Your Kinko balance is too low for the refund"],
];

export default function DevelopersPage() {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="sticky top-0 z-20 bg-white shadow-[0_1px_0_rgba(0,0,0,0.06)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="text-sm font-semibold text-muted">Developers</span>
          </div>
          <nav className="flex items-center gap-2 text-sm">
            <a href={`${API}/api-docs`} className="btn-ghost">
              API explorer ↗
            </a>
            <Link href="/dashboard/merchant/developers" className="btn-outline h-9">
              Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-10 px-5 py-10 md:grid-cols-[200px_1fr]">
        <aside className="hidden md:block">
          <nav className="sticky top-24 space-y-1 text-sm" aria-label="On this page">
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="block rounded-lg px-2 py-1 text-muted hover:bg-chip hover:text-ink">
                {label}
              </a>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 max-w-3xl space-y-12 text-[15px] leading-relaxed text-ink-soft">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold text-ink">Accept payments with Kinko</h1>
            <p>
              Add Kinko to your store as a payment method, next to cards and wallets. You create a charge from your
              server, send your customer to the Kinko checkout, and Kinko tells your server when the charge is paid with
              a signed webhook. Test keys let you build the whole integration without moving money.
            </p>
            <p className="text-sm">
              Base URL: <C>{API}</C> · Full reference: <a className="font-semibold text-kinko-link hover:underline" href={`${API}/api-docs`}>/api-docs</a>{" "}
              · OpenAPI file: <a className="font-semibold text-kinko-link hover:underline" href={`${API}/api-docs/openapi.yaml`}>openapi.yaml</a>{" "}
              (import it into Postman or Insomnia, or generate a client from it).
            </p>
          </div>

          <a
            href={`${API}/api-docs`}
            className="card flex items-center justify-between gap-4 border border-kinko/20 p-5 transition hover:shadow-md"
          >
            <div>
              <p className="font-bold text-ink">Try the API in your browser</p>
              <p className="mt-1 text-sm">
                Open the API explorer, paste your test key (<C>kinko_sk_test_…</C>) and send real requests: create a charge,
                simulate its payment, refund it. Test keys never move money.
              </p>
            </div>
            <span className="btn-kinko shrink-0">Open explorer →</span>
          </a>

          <Section id="quickstart" title="Quickstart: your first charge in 5 minutes">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <Link href="/register" className="font-semibold text-kinko-link hover:underline">Create a business account</Link> and log in.
              </li>
              <li>
                In <strong>Merchant → API keys &amp; webhooks</strong>, create a <strong>Test</strong> key. Copy it: it is shown once.
              </li>
              <li>
                Set your webhook URL there too and copy the signing secret (also shown once). Every delivery is listed there
                with its full payload and your server&apos;s response code.
              </li>
              <li>Create a charge from your server:</li>
            </ol>
            <Code title="Create a charge (test mode)">{`
curl -X POST ${API}/api/v1/merchant/payment_requests \\
  -H "Authorization: Bearer $KINKO_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order-1001" \\
  -d '{
    "amount_cents": 4990,
    "description": "Order #1001",
    "external_reference": "1001",
    "success_url": "https://shop.example/orders/1001/thanks",
    "cancel_url": "https://shop.example/cart"
  }'
`}</Code>
            <ol start={5} className="list-decimal space-y-2 pl-5">
              <li>
                Redirect your customer to the <C>checkout_url</C> in the response. On a test charge, click{" "}
                <strong>Simulate successful payment</strong>: you are sent to your <C>success_url</C> and your webhook receives{" "}
                <C>payment_request.paid</C>.
              </li>
            </ol>
          </Section>

          <Section id="flow" title="How a payment works">
            <Code>{`
Your server ── POST /merchant/payment_requests ──▶ Kinko      (charge: pending, checkout_url)
Your site   ── redirect customer to checkout_url ──▶ Kinko checkout
Customer    ── logs in to Kinko and pays ──▶ Kinko           (charge: paid)
Kinko       ── POST payment_request.paid (signed) ──▶ your webhook URL  → fulfill the order
Kinko       ── redirect customer to success_url?payment_request=<id> ──▶ your site
`}</Code>
            <p>
              <strong>Fulfill orders from the webhook</strong> (or after confirming with{" "}
              <C>GET /merchant/payment_requests/:id</C>), never from the redirect alone: anyone can open your success URL.
              The redirect is just to show the customer a &ldquo;thank you&rdquo; page.
            </p>
            <p>
              Instead of the redirect you can also show the payment <C>code</C> (or its QR code at{" "}
              <C>GET /api/v1/payment_requests/:code/qr</C>), which the customer pastes under <strong>Pay</strong> in the Kinko app.
            </p>
          </Section>

          <Section id="auth" title="Authentication">
            <p>
              Send your secret key from your server: <C>Authorization: Bearer kinko_sk_live_…</C> (or <C>kinko_sk_test_…</C>).
              Never put it in a browser, a mobile app or a git repository. Keys are shown once; Kinko only stores a digest.
              Revoke a key in the dashboard and it stops working immediately.
            </p>
            <p>
              API keys can create, read, cancel, simulate and refund charges. They can&apos;t create other keys or change your
              webhook: that needs a dashboard session, so a leaked key can&apos;t take over your account.
            </p>
          </Section>

          <Section id="charges" title="Charges">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted uppercase">
                  <tr>
                    <th className="py-2 pr-4">Field</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  <tr><td className="py-2 pr-4"><C>amount_cents</C> *</td><td>Positive integer, in cents (USD)</td></tr>
                  <tr><td className="py-2 pr-4"><C>description</C> *</td><td>Up to 140 chars, shown to the customer</td></tr>
                  <tr><td className="py-2 pr-4"><C>external_reference</C></td><td>Your order id (up to 100 chars)</td></tr>
                  <tr><td className="py-2 pr-4"><C>success_url</C> / <C>cancel_url</C></td><td>Hosted checkout redirects (https; http allowed in development)</td></tr>
                  <tr><td className="py-2 pr-4"><C>expires_in</C></td><td>Seconds, default 86400, clamped to 5 min … 30 days</td></tr>
                  <tr><td className="py-2 pr-4"><C>max_installments</C></td><td>0 to 12: accepts the <a href="#card" className="font-semibold text-kinko-link hover:underline">Kinko credit card</a>. Default: your dashboard setting</td></tr>
                  <tr><td className="py-2 pr-4"><C>interest_free_installments</C></td><td><C>true</C> or <C>false</C>. Default: your dashboard setting</td></tr>
                  <tr><td className="py-2 pr-4"><C>metadata</C></td><td>Up to 20 string key/values, returned as-is</td></tr>
                </tbody>
              </table>
            </div>
            <p>
              Status: <C>pending</C> → <C>paid</C> | <C>canceled</C> (you canceled) | <C>expired</C>. A refunded charge stays{" "}
              <C>paid</C>, with <C>amount_refunded_cents</C> and <C>refunded</C>.
            </p>
            <Code title="Read, list, reconcile, cancel">{`
curl ${API}/api/v1/merchant/payment_requests/$ID -H "Authorization: Bearer $KINKO_SECRET_KEY"
curl "${API}/api/v1/merchant/payment_requests?status=paid&updated_since=2026-12-01T00:00:00Z" -H "Authorization: Bearer $KINKO_SECRET_KEY"
curl -X POST ${API}/api/v1/merchant/payment_requests/$ID/cancel -H "Authorization: Bearer $KINKO_SECRET_KEY"
`}</Code>
          </Section>

          <Section id="checkout" title="Hosted checkout">
            <p>
              Every charge has a <C>checkout_url</C>. The page shows your business name, the amount and the description,
              lets the customer log in and pay from their Kinko account, scan a QR code with the Kinko app, or use the Kinko
              credit card if you accept it. Then Kinko sends them to{" "}
              <C>success_url?payment_request=&lt;id&gt;</C>. If they give up, the &ldquo;Cancel&rdquo; link sends them to{" "}
              <C>cancel_url?payment_request=&lt;id&gt;</C> (the charge stays pending until it expires or you cancel it).
            </p>
            <Code title="Node.js (Express): start the payment">{`
app.post("/checkout", async (req, res) => {
  const order = await createOrder(req.body);
  const r = await fetch("${API}/api/v1/merchant/payment_requests", {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${process.env.KINKO_SECRET_KEY}\`,
      "Content-Type": "application/json",
      "Idempotency-Key": \`order-\${order.id}\`,
    },
    body: JSON.stringify({
      amount_cents: order.totalCents,
      description: \`Order #\${order.id}\`,
      external_reference: String(order.id),
      success_url: \`https://shop.example/orders/\${order.id}/thanks\`,
      cancel_url: "https://shop.example/cart",
    }),
  });
  const charge = await r.json();
  if (!r.ok) return res.status(502).json(charge.error);
  await saveKinkoChargeId(order.id, charge.id);
  res.redirect(303, charge.checkout_url);
});
`}</Code>
          </Section>

          <Section id="card" title="Kinko credit card, in installments">
            <p>
              The same charge can also be paid with the customer&apos;s Kinko credit card, in up to 12 installments.{" "}
              <strong>You receive 95% of the price at once</strong>, whatever the number of installments; the other 5% is the card fee
              (<C>fee_cents</C>). Kinko collects the invoices and takes the risk. Payments from a Kinko account have no fee.
            </p>
            <p>
              Turn it on for every charge in <strong>Merchant → Card payments</strong>, or per charge with{" "}
              <C>max_installments</C>: <C>0</C> doesn&apos;t accept the card, <C>1</C> accepts one payment, <C>2</C> to <C>12</C> accept
              installments. You also decide who pays for the time: with <C>interest_free_installments: true</C> the customer pays only the
              price; with <C>false</C> they pay 1% a month on top, to Kinko, and you still receive the same.
            </p>
            <Code title="Accept up to 12 interest-free installments">{`
curl -X POST ${API}/api/v1/merchant/payment_requests \\
  -H "Authorization: Bearer $KINKO_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order-1002" \\
  -d '{
    "amount_cents": 120000,
    "description": "Order #1002",
    "max_installments": 12,
    "interest_free_installments": true,
    "success_url": "https://shop.example/orders/1002/thanks",
    "cancel_url": "https://shop.example/cart"
  }'
`}</Code>
            <p>
              Nobody types a card number, so there is nothing for your store to protect or leak. You only send the customer to{" "}
              <C>checkout_url</C>; everything below happens between the customer and Kinko, as in 3-D Secure:
            </p>
            <Code>{`
1. Your store   ── opens checkout_url (same tab or a new one) ──▶ Kinko's secure page
2. Customer     ── chooses "Kinko credit card", types their ACCOUNT number, picks 1x to 12x
3. Kinko app    ── shows a 6-digit code: works once, for 1 minute ──▶ customer types it on the page
4. Kinko app    ── "Payment requested by <your store>: total, 12 x $100.00, without interest. Authorize?" ──▶ Yes / No
5. Kinko        ── POST payment_request.paid (signed) ──▶ your webhook URL → fulfill the order
6. Kinko's page ── returns the customer to success_url?payment_request=<id>
`}</Code>
            <Code title="Open the checkout in a new tab">{`
<a href="https://kinko.example/pay/KNK1…" target="_blank" rel="noopener">Pay with Kinko</a>
`}</Code>
            <p>
              Don&apos;t put <C>checkout_url</C> in an iframe: customers must be able to check that they are on Kinko&apos;s address.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted uppercase">
                  <tr>
                    <th className="py-2 pr-4">If</th>
                    <th className="py-2">Then</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  <tr><td className="py-2 pr-4">The customer has no Kinko card</td><td>The page says so and offers their Kinko account: balance, QR code or payment code</td></tr>
                  <tr><td className="py-2 pr-4">They answer No, or the code expires</td><td>The charge stays <C>pending</C>; they can try again until <C>expires_at</C></td></tr>
                  <tr><td className="py-2 pr-4">Not enough limit, or card blocked</td><td>Refused by Kinko; the charge stays <C>pending</C> and you are not told why</td></tr>
                </tbody>
              </table>
            </div>
            <p>The paid charge, in the webhook and in the API, says how it was paid and nothing about the card:</p>
            <Code title="payment_request.paid → data">{`
{
  "status": "paid", "amount_cents": 120000, "fee_cents": 6000,
  "payment_method": "credit_card", "installments": 12,
  "max_installments": 12, "interest_free_installments": true
}
`}</Code>
            <p>
              <strong>Refunds</strong> use the same call and go back to the customer&apos;s card. You return the price you refund; the 5%
              fee is not returned. To test, choose the card and the installments on the checkout page of a test charge, or send{" "}
              <C>{`{ "installments": 12 }`}</C> to <C>simulate_payment</C>.
            </p>
          </Section>

          <Section id="webhooks" title="Webhooks">
            <p>
              Events: <C>payment_request.paid</C>, <C>.canceled</C>, <C>.expired</C>, <C>.refunded</C>. The body is{" "}
              <C>{`{ id, object: "event", type, livemode, created_at, data }`}</C>, and <C>data</C> is the charge. Answer any{" "}
              <C>2xx</C> within 5 seconds. Anything else is retried after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h and 24 h
              (about 45 hours). After that you can resend it from the dashboard. Events can arrive more than once: use{" "}
              <C>Kinko-Event-Id</C> to process each one once.
            </p>
            <p>
              <C>Kinko-Signature: t=&lt;unix time&gt;,v1=&lt;hex HMAC-SHA256 of &quot;t.raw_body&quot;&gt;</C>. Compute the HMAC
              over the <strong>raw</strong> body with your signing secret, compare in constant time, reject timestamps older
              than 5 minutes. After you rotate the secret, there are two <C>v1</C> values for 24 hours: accept if any matches.
            </p>
            <Code title="Node.js (Express)">{`
import crypto from "node:crypto";
import express from "express";

export function verifyKinkoSignature(rawBody, header, secret, toleranceSec = 300) {
  const pairs = (header ?? "").split(",").map((kv) => kv.trim().split("="));
  const t = Number(pairs.find(([k]) => k === "t")?.[1]);
  const sigs = pairs.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isInteger(t) || sigs.length === 0 || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex"));
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(expected, Buffer.from(s)));
}

app.post("/webhooks/kinko", express.raw({ type: "application/json" }), async (req, res) => {
  const raw = req.body.toString("utf8");
  if (!verifyKinkoSignature(raw, req.get("Kinko-Signature"), process.env.KINKO_WEBHOOK_SECRET)) return res.sendStatus(400);
  const event = JSON.parse(raw);
  if (await alreadyProcessed(event.id)) return res.sendStatus(200);
  if (event.type === "payment_request.paid") await markOrderPaid(event.data.external_reference, event.data.id);
  if (event.type === "payment_request.refunded") await recordRefund(event.data.external_reference, event.data.amount_refunded_cents);
  await rememberEvent(event.id);
  res.sendStatus(200);
});
`}</Code>
            <Code title="Ruby (Rails)">{`
def valid_kinko_signature?(raw_body, header, secret, tolerance: 300)
  pairs = header.to_s.split(",").filter_map { |kv| kv.strip.split("=", 2) if kv.include?("=") }
  t = Integer(pairs.find { |k, _| k == "t" }&.last, exception: false)
  sigs = pairs.filter_map { |k, v| v if k == "v1" }
  return false unless t && sigs.any? && (Time.now.to_i - t).abs <= tolerance

  expected = OpenSSL::HMAC.hexdigest("SHA256", secret, "#{t}.#{raw_body}")
  sigs.any? { |s| ActiveSupport::SecurityUtils.secure_compare(expected, s) }
end
`}</Code>
          </Section>

          <Section id="idempotency" title="Idempotency">
            <p>
              Send <C>Idempotency-Key</C> on every <C>POST</C> that creates a charge or a refund (your order id is a good key).
              A retry with the same key returns the original object with <C>200</C>; the same key with any different parameter
              returns <C>409 idempotency_conflict</C>. Live and test keys have separate key spaces.
            </p>
          </Section>

          <Section id="testing" title="Test mode">
            <p>
              Test keys (<C>kinko_sk_test_…</C>) create test charges (<C>livemode: false</C>). They only see test charges, and
              test charges never move money: a Kinko user can&apos;t pay them with real balance. Pay one with:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>the <strong>Simulate successful payment</strong> button on its <C>checkout_url</C> (tests your redirect too), or</li>
              <li><C>POST /api/v1/merchant/payment_requests/:id/simulate_payment</C>, or the button in the dashboard (Test mode).</li>
            </ul>
            <p>
              Webhooks for test events go to the same endpoint with <C>&quot;livemode&quot;: false</C>. Refunds work in test mode
              too.
            </p>
          </Section>

          <Section id="refunds" title="Refunds">
            <Code>{`
curl -X POST ${API}/api/v1/merchant/payment_requests/$ID/refunds \\
  -H "Authorization: Bearer $KINKO_SECRET_KEY" -H "Content-Type: application/json" \\
  -H "Idempotency-Key: refund-1001-1" \\
  -d '{ "amount_cents": 1000, "reason": "Item out of stock" }'   # omit amount_cents to refund everything left
`}</Code>
            <p>
              Partial refunds can be repeated until the whole amount is refunded. The money comes from your Kinko balance;
              if it is too low you get <C>insufficient_funds_for_refund</C> and nothing changes. You receive{" "}
              <C>payment_request.refunded</C>.
            </p>
          </Section>

          <Section id="errors" title="Errors">
            <Code>{`{ "error": { "type": "invalid_request_error", "code": "parameter_missing", "message": "Missing parameter: amount_cents", "param": "amount_cents" } }`}</Code>
            <p>Match on <C>code</C>; <C>message</C> is for humans and may change.</p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted uppercase">
                  <tr>
                    <th className="py-2 pr-4">code</th>
                    <th className="py-2 pr-4">HTTP</th>
                    <th className="py-2">Meaning</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {ERROR_CODES.map(([code, status, meaning]) => (
                    <tr key={code}>
                      <td className="py-2 pr-4"><C>{code}</C></td>
                      <td className="py-2 pr-4 tabular-nums">{status}</td>
                      <td className="py-2">{meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="live" title="Going live checklist">
            <ul className="list-disc space-y-1 pl-5">
              <li>Swap the test key for a live key (<C>kinko_sk_live_…</C>) in your server&apos;s environment.</li>
              <li>Webhook URL is public <C>https</C>, verifies the signature and de-duplicates by event id.</li>
              <li>Orders are fulfilled from the webhook (or a <C>GET</C>), not from the success redirect.</li>
              <li>Every create and refund call sends an <C>Idempotency-Key</C>.</li>
              <li>A nightly job lists <C>?updated_since=</C> to reconcile anything a webhook missed.</li>
            </ul>
          </Section>

          <Section id="changelog" title="Changelog (/v1)">
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>2026-12-24:</strong> Kinko credit card with up to 12 installments: <C>max_installments</C> and{" "}
                <C>interest_free_installments</C> on charges, <C>payment_method</C> and <C>installments</C> on paid charges,{" "}
                <C>fee_cents</C> on card sales. Charges don&apos;t accept the card until you turn it on.
              </li>
              <li>
                <strong>2026-12-16:</strong> hosted checkout (<C>checkout_url</C>, <C>success_url</C>, <C>cancel_url</C>), test
                mode keys and <C>simulate_payment</C>, refunds and <C>payment_request.refunded</C>, machine-readable error codes
                (new error shape), <C>updated_since</C> filter, webhook retries for ~45 h and manual resend, webhook secret shown
                once with a 24 h rotation overlap, OpenAPI reference at <C>/api-docs</C>. New keys are{" "}
                <C>kinko_sk_live_…</C>; older <C>kinko_sk_…</C> keys keep working as live keys.
              </li>
              <li><strong>2026-11-07:</strong> charges, payment codes and QR codes, API keys and signed webhooks.</li>
            </ul>
          </Section>
        </article>
      </div>
    </div>
  );
}
