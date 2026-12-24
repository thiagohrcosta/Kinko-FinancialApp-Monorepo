# Integrating Kinko as a payment method

This guide is for **another application** (a store, a SaaS, a booking site…) that wants to accept Kinko the way it
would accept Pagar.me, Vindi or Stripe: create a charge on the server, send the customer to a hosted checkout, get a
signed webhook when it's paid, and refund it if needed.

* Interactive API reference: `http://localhost:3000/api-docs` (OpenAPI 3.1 at `/api-docs/openapi.yaml`, importable
  into Postman or Insomnia, or usable to generate a client).
* Developer portal: `http://localhost:3001/developers`.
* How the gateway works inside Kinko (ledger, locks, webhook outbox): [backend/docs/payment-gateway.md](../backend/docs/payment-gateway.md).

## 1. Run Kinko

```bash
cp backend/.env.example backend/.env   # placeholders are enough for the gateway
docker compose up                       # API on :3000, web (checkout, dashboard) on :3001
```

The first boot creates and migrates the database. The gateway doesn't need real Stripe keys: Stripe is only used for
card deposits into Kinko balances.

| Variable | Where | Default | Purpose |
| --- | --- | --- | --- |
| `KINKO_CHECKOUT_BASE_URL` | backend | `http://localhost:3001` | Public URL of the web app; `checkout_url` is `<this>/pay/<code>` |
| `KINKO_PUBLIC_API_URL` | web | `http://localhost:3000` | API URL shown in the developer portal |

## 2. Get credentials

1. Open `http://localhost:3001/register` and create a **business** account (your store).
2. **Merchant → API keys & webhooks**:
   * create a **Test** key (`kinko_sk_test_…`) and later a **Live** key (`kinko_sk_live_…`). Each is shown once.
   * set the **webhook URL** of your app and copy the **signing secret** (`kinko_whsec_…`), also shown once.

In your app's environment:

```bash
KINKO_API_URL=http://localhost:3000
KINKO_SECRET_KEY=kinko_sk_test_...
KINKO_WEBHOOK_SECRET=kinko_whsec_...
```

> **Webhooks to an app on your machine.** Kinko runs in Docker, so `localhost` inside it is the container. Use
> `http://host.docker.internal:<port>/<path>` as the webhook URL (the compose file maps it on Linux too). Plain `http`
> and local hosts are only accepted in development; in production the URL must be public `https`.

## 3. The payment flow

```
Your server ── POST /api/v1/merchant/payment_requests ──▶ Kinko   → { id, status: "pending", checkout_url, … }
Your site   ── 303 redirect to checkout_url ──────────────▶ Kinko checkout (/pay/<code>)
Customer    ── logs in to Kinko, confirms ────────────────▶ charge paid (ledger: customer −, you +)
Kinko       ── POST payment_request.paid (signed) ────────▶ your webhook  → mark the order paid
Kinko       ── redirect to success_url?payment_request=<id> ▶ your "thank you" page
```

**Fulfill orders from the webhook** (or after confirming with `GET /merchant/payment_requests/:id`), never from the
redirect: anyone can open your success URL.

### 3.1 Create the charge and redirect (Node.js / Express)

```js
app.post("/checkout", async (req, res) => {
  const order = await createOrder(req.body);

  const r = await fetch(`${process.env.KINKO_API_URL}/api/v1/merchant/payment_requests`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.KINKO_SECRET_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `order-${order.id}`, // a retry returns the same charge
    },
    body: JSON.stringify({
      amount_cents: order.totalCents,
      description: `Order #${order.id}`,
      external_reference: String(order.id),
      metadata: { customer_id: String(order.customerId) },
      success_url: `https://shop.example/orders/${order.id}/thanks`,
      cancel_url: "https://shop.example/cart",
      expires_in: 3600,
    }),
  });
  const charge = await r.json();
  if (!r.ok) throw new Error(`Kinko ${charge.error.code}: ${charge.error.message}`);

  await saveKinkoChargeId(order.id, charge.id);
  res.redirect(303, charge.checkout_url);
});
```

Ruby (Rails):

```ruby
response = Net::HTTP.post(
  URI("#{ENV['KINKO_API_URL']}/api/v1/merchant/payment_requests"),
  {
    amount_cents: order.total_cents, description: "Order ##{order.id}", external_reference: order.id.to_s,
    success_url: thanks_order_url(order), cancel_url: cart_url
  }.to_json,
  "Authorization" => "Bearer #{ENV['KINKO_SECRET_KEY']}", "Content-Type" => "application/json",
  "Idempotency-Key" => "order-#{order.id}"
)
charge = JSON.parse(response.body)
raise "Kinko #{charge.dig('error', 'code')}" unless response.is_a?(Net::HTTPSuccess)

order.update!(kinko_charge_id: charge["id"])
redirect_to charge["checkout_url"], allow_other_host: true, status: :see_other
```

| Field | Required | Notes |
| --- | --- | --- |
| `amount_cents` | yes | Positive integer, in cents (USD) |
| `description` | yes | Up to 140 chars, shown to the customer |
| `external_reference` | no | Your order id (up to 100 chars), comes back in every webhook |
| `success_url` / `cancel_url` | no | Hosted checkout redirects; Kinko appends `?payment_request=<id>` |
| `expires_in` | no | Seconds, default 86400, clamped to 5 min … 30 days |
| `metadata` | no | Up to 20 string key/values |
| `max_installments` | no | 0 to 12. Accepts the Kinko credit card (see 3.1.1). Default: your dashboard setting |
| `interest_free_installments` | no | `true` or `false`. Default: your dashboard setting |

Instead of redirecting you can show the payment `code` (or the QR code at `GET /api/v1/payment_requests/:code/qr`):
the customer pastes it under **Pay** in the Kinko web or mobile app. The webhook is the same.

### 3.1.1 Accept the Kinko credit card, in installments

The same charge can also be paid with the customer's **Kinko credit card**. You are paid at once, whatever the number of
installments; Kinko collects the invoices and takes the risk.

**Turn it on** in one of two ways:

* for every charge, without touching your code: **Merchant → Card payments** in the dashboard;
* per charge: send `max_installments` (and, if you want, `interest_free_installments`).

```js
body: JSON.stringify({
  amount_cents: 120000,
  description: "Order #1001",
  max_installments: 12,             // 0: no card · 1: card, one payment · 2 to 12: installments
  interest_free_installments: true, // false: the customer pays 1% a month on top, to Kinko
  success_url: "https://shop.example/orders/1001/thanks",
  cancel_url: "https://shop.example/cart",
}),
```

**What you receive:** 95% of the price, right away. The other 5% is the card fee, in `fee_cents`. On $1,200.00 in 12
installments you get $1,140.00 now. Payments from a Kinko account keep costing you nothing.

**What the customer does.** Nobody types a card number, so there is nothing for your store to protect or leak. You only
send the customer to `checkout_url`:

```
Your store     ── opens checkout_url (same tab or a new one) ─▶ Kinko's secure page
Customer       ── chooses "Kinko credit card", types their ACCOUNT number, picks 1x to 12x
Kinko app      ── shows a 6-digit code (works once, for 1 minute) ─▶ customer types it on the page
Kinko app      ── "Payment requested by <your store>. Total. 12 x $100.00, interest-free. Authorize?" ─▶ Yes / No
Kinko          ── payment_request.paid (signed) ─▶ your webhook
Kinko's page   ── returns to success_url
```

| Situation | What happens |
| --- | --- |
| The customer has no Kinko card | The page says so and offers payment from their Kinko account (balance, QR code or payment code) |
| They answer No, or the code expires | The charge stays `pending`; they can try again until `expires_at` |
| Not enough card limit, or card blocked | Refused in the customer's app; the charge stays `pending` |

To open the checkout in a new tab, link to it and let the webhook update your own page:

```html
<a href="https://kinko.example/pay/KNK1…" target="_blank" rel="noopener">Pay with Kinko</a>
```

Don't put `checkout_url` in an iframe: customers must be able to check they are on Kinko's address.

**The paid charge** (webhook and API) tells you how it was paid, and nothing about the card:

```json
{ "status": "paid", "amount_cents": 120000, "fee_cents": 6000,
  "payment_method": "credit_card", "installments": 12,
  "max_installments": 12, "interest_free_installments": true }
```

**Refunds** use the same call (3.3) and go back to the customer's card: installments not billed yet are reduced first. You
return the price you refund, and the 5% fee is not returned.

### 3.2 Receive the webhook

```js
import crypto from "node:crypto";
import express from "express";

function verifyKinkoSignature(rawBody, header, secret, toleranceSec = 300) {
  const pairs = (header ?? "").split(",").map((kv) => kv.trim().split("="));
  const t = Number(pairs.find(([k]) => k === "t")?.[1]);
  const sigs = pairs.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isInteger(t) || sigs.length === 0 || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"));
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(expected, Buffer.from(s)));
}

// express.raw: the signature is computed over the exact bytes Kinko sent.
app.post("/webhooks/kinko", express.raw({ type: "application/json" }), async (req, res) => {
  const raw = req.body.toString("utf8");
  if (!verifyKinkoSignature(raw, req.get("Kinko-Signature"), process.env.KINKO_WEBHOOK_SECRET)) {
    return res.sendStatus(400);
  }
  const event = JSON.parse(raw);
  if (await alreadyProcessed(event.id)) return res.sendStatus(200); // deliveries can repeat

  const charge = event.data; // the same object GET /merchant/payment_requests/:id returns
  switch (event.type) {
    case "payment_request.paid":     await markOrderPaid(charge.external_reference, charge.id); break;
    case "payment_request.expired":
    case "payment_request.canceled": await releaseOrder(charge.external_reference); break;
    case "payment_request.refunded": await recordRefund(charge.external_reference, charge.amount_refunded_cents); break;
  }
  await rememberEvent(event.id);
  res.sendStatus(200);
});
```

Ruby:

```ruby
def valid_kinko_signature?(raw_body, header, secret, tolerance: 300)
  pairs = header.to_s.split(",").filter_map { |kv| kv.strip.split("=", 2) if kv.include?("=") }
  t = Integer(pairs.find { |k, _| k == "t" }&.last, exception: false)
  sigs = pairs.filter_map { |k, v| v if k == "v1" }
  return false unless t && sigs.any? && (Time.now.to_i - t).abs <= tolerance

  expected = OpenSSL::HMAC.hexdigest("SHA256", secret, "#{t}.#{raw_body}")
  sigs.any? { |s| ActiveSupport::SecurityUtils.secure_compare(expected, s) }
end
# In the controller: valid_kinko_signature?(request.raw_post, request.headers["Kinko-Signature"], ENV["KINKO_WEBHOOK_SECRET"])
```

Rules:

* `Kinko-Signature: t=<unix time>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`. Reject timestamps older than 5 minutes.
* After you rotate the secret, deliveries carry **two** `v1` values for 24 hours (new and previous secret): accept if
  any matches, so you can deploy the new secret without missing events.
* Answer any `2xx` within 5 seconds. Otherwise Kinko retries after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h and 24 h
  (8 attempts, about 45 hours), then marks the delivery `failed`; you can **Resend** it from the dashboard.
* A delivery can arrive more than once: de-duplicate by `event.id` (also in the `Kinko-Event-Id` header).
* Missed something? `GET /api/v1/merchant/payment_requests?updated_since=<ISO 8601>` lists every charge changed since then.

Event body:

```json
{
  "id": "evt_9ddcd2af-efab-4aed-b1c5-c0341f470a85",
  "object": "event",
  "type": "payment_request.paid",
  "livemode": true,
  "created_at": "2026-12-16T01:40:23Z",
  "data": { "id": "37ec22c2-…", "object": "payment_request", "status": "paid", "amount_cents": 12990,
            "external_reference": "1001", "payer": { "account_uuid": "…", "name": "…" }, "refunds": [], … }
}
```

### 3.3 Refund

```bash
curl -X POST $KINKO_API_URL/api/v1/merchant/payment_requests/$CHARGE_ID/refunds \
  -H "Authorization: Bearer $KINKO_SECRET_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: refund-1001-1" \
  -d '{ "amount_cents": 1000, "reason": "Item out of stock" }'   # omit amount_cents to refund everything left
```

Partial refunds can repeat until the whole amount is refunded. The money comes back from your Kinko balance; if it is
too low the call fails with `insufficient_funds_for_refund` and nothing changes. A refunded charge stays `paid`, with
`amount_refunded_cents` and `refunded: true` once fully refunded, and you receive `payment_request.refunded`.

### 3.4 Pay out a seller

A marketplace collects the whole price with a charge, keeps its commission and pays the rest to the seller. The seller
only gives you their **Kinko account number** (`account_uuid`). Never ask sellers for an API key: yours is enough.

```
Customer ── pays the charge: 100.00 ──▶ your Kinko account ── payout: 90.00 ──▶ seller's Kinko account
                                        (10.00 stays with you)
```

After `payment_request.paid`, from a background job:

```bash
curl -X POST $KINKO_API_URL/api/v1/merchant/payouts \
  -H "Authorization: Bearer $KINKO_SECRET_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: payout-1001" \
  -d '{ "destination_account_uuid": "0b8f8a3e-5f0c-4a52-9d53-0e3a3b1f7c11", "amount_cents": 9000,
        "description": "Sale #1001", "external_reference": "1001" }'
# → 201 { "id": "…", "object": "payout", "status": "paid", "amount_cents": 9000, "paid_at": "…", … }
```

| Field | Required | Notes |
| --- | --- | --- |
| `Idempotency-Key` (header) | yes | One per payout, stored on your side **before** the call |
| `destination_account_uuid` | yes | The recipient's Kinko account number |
| `amount_cents` | yes | What the recipient gets. Compute your commission in integer cents; Kinko deducts nothing |
| `description` | yes | Up to 140 chars, shown in both statements |
| `external_reference` | no | Your id (up to 100 chars) |
| `metadata` | no | Up to 20 string key/values |

* The money moves immediately: a `2xx` means the recipient has it.
* **After a timeout or a `5xx`, retry with the same key and body.** If the first call paid, you get the same payout
  back (`200`) and nothing moves again.
* `422 insufficient_funds`: your balance is too low and nothing moved. The payout is `failed` and you receive
  `payout.failed`. Add funds and retry with the **same key**; a new key would be a second payout.
* Read one with `GET /api/v1/merchant/payouts/:id`. You also receive a `payout.paid` webhook, with the payout in `data`.
* A payout can't be reversed, and refunding the charge later takes the whole refund from **your** balance. Pay out when
  you no longer expect a refund.

## 4. Test mode

Use the **test key** while you build. Test charges (`livemode: false`) never move money, can't be paid with a real
balance, and are only visible to test keys (and to the dashboard's **Test mode** toggle). To pay one:

* open its `checkout_url` and click **Simulate successful payment**: you go through your `success_url` and receive
  the webhook (`"livemode": false`), exactly like a real payment; or
* `POST /api/v1/merchant/payment_requests/:id/simulate_payment` from a test or CI script. Add
  `{ "installments": 12 }` to simulate the Kinko credit card, with its real `fee_cents` (the charge needs
  `max_installments`). The checkout page of a test charge offers the same choice.

Refunds, payouts, cancellation, expiry and webhooks all work in test mode. Test payouts need an existing destination
account, don't check your balance and are always `paid`.

## 5. Errors

```json
{ "error": { "type": "invalid_request_error", "code": "parameter_missing", "message": "Missing parameter: amount_cents", "param": "amount_cents" } }
```

Match on `code`; `message` is for humans and may change. Validation errors (`validation_failed`) also have
`details` with every message.

| code | HTTP | When |
| --- | --- | --- |
| `parameter_missing` | 400 | A required parameter is missing (`param` names it) |
| `parameter_invalid` | 422 | Invalid value: `expires_in`, `metadata`, `status`, `updated_since`, `amount_cents` |
| `validation_failed` | 422 | The charge is invalid (e.g. `success_url` not an absolute https URL) |
| `authentication_required` / `invalid_api_key` / `invalid_token` | 401 | No credential, unknown or revoked key, bad session |
| `access_blocked` | 403 | Kinko blocked the login that owns the key: contact support. Payments you receive still settle |
| `business_account_required` / `session_required` | 403 | Not a business account; API key on a dashboard-only endpoint |
| `resource_missing` | 404 | Not found, another merchant's, or the other mode's |
| `idempotency_conflict` | 409 | `Idempotency-Key` reused with different parameters |
| `already_paid` | 409 | The charge was paid by someone else |
| `expired`, `canceled`, `not_cancelable` | 422 | The charge's state doesn't allow it |
| `live_mode_charge` | 422 | Only test charges can be simulated |
| `not_refundable`, `refund_exceeds_amount`, `insufficient_funds_for_refund` | 422 | Refund refused |
| `account_not_found` | 404 | The payout's destination account doesn't exist |
| `account_blocked` | 422 | Payout or refund refused: your account is blocked until its debt is paid |
| `card_not_accepted`, `invalid_installments` | 422 | Card simulation: the charge doesn't accept the card, or not that many installments |

The checkout page handles the customer's own card errors (`no_credit_card`, `card_unavailable`, `credit_limit_exceeded`,
`invalid_authorization_code`, `authorization_expired`, `too_many_attempts`). Your server never receives them.

| code | HTTP | When |
| --- | --- | --- |
| `same_account`, `insufficient_funds` | 422 | Payout refused: it goes to your own account, or your balance is too low |

## 6. Going live checklist

- [ ] Replace the test key with a live key (`kinko_sk_live_…`) in the server environment. Never in a browser or app.
- [ ] Webhook URL is public `https`, verifies the signature over the raw body and de-duplicates by event id.
- [ ] Orders are fulfilled from the webhook or a `GET`, never from the success redirect.
- [ ] Every create, refund and payout sends an `Idempotency-Key` (your order id).
- [ ] If you accept the card, your accounting uses `amount_cents - fee_cents` as the amount received.
- [ ] A periodic job reconciles with `?updated_since=`.
- [ ] `KINKO_CHECKOUT_BASE_URL` points to the public web URL of Kinko.
