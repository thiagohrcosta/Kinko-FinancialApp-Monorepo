# Kinko Payment Gateway: merchant API

Businesses use Kinko to charge their customers. A charge (`payment_request`) has a
**payment code** that the customer pastes under **Pay** in Kinko, or scans as a QR code.
Kinko debits the customer, credits the merchant's Kinko account and notifies the
merchant by webhook.

Merchants only ever use **Kinko API keys** (`kinko_sk_live_…`, or `kinko_sk_test_…` in
test mode). They never get or use Stripe credentials.

> **Integrating another application?** Start with the step-by-step guide
> [docs/integrating-kinko.md](../../docs/integrating-kinko.md), the developer portal
> (`/developers` in the web app) and the interactive API reference served by the API at
> `/api-docs` (OpenAPI 3.1 in [openapi.yaml](openapi.yaml); paste a test key there and send
> real requests). It covers the hosted checkout (`checkout_url`, `success_url`,
> `cancel_url`), test mode, refunds and every error code. This page is the reference for
> how the gateway behaves.

## Authentication

| Credential | Header | Can use |
| --- | --- | --- |
| API key (server-to-server) | `Authorization: Bearer kinko_sk_…` | `payment_requests`, `refunds` and `payouts` |
| Dashboard session (JWT from `/api/v1/auth/login`) | `Authorization: Bearer <jwt>` | everything below, including `api_keys` and `webhook_endpoint` |

* Only **business** accounts can use the merchant API (`403`, code `business_account_required`).
* API keys **cannot** manage API keys or webhooks (`403`), so a leaked key cannot
  create new keys or redirect your webhooks. A live key **can** spend your balance
  (refunds and payouts), so keep it on your server only.
* Keys are shown **once**, at creation. Kinko stores only their SHA-256 digest.
  Revoke a key you no longer trust: it stops working right away.

Create a key from the dashboard (**Merchant → API keys & webhooks**) or:

```bash
curl -X POST $KINKO/api/v1/merchant/api_keys \
  -H "Authorization: Bearer $DASHBOARD_JWT" -H "Content-Type: application/json" \
  -d '{"name":"Production"}'
# → { "id": 1, "name": "Production", "masked_key": "kinko_sk_…pBLx", "secret": "kinko_sk_…", … }
```

## Charges

### Create

```bash
curl -X POST $KINKO/api/v1/merchant/payment_requests \
  -H "Authorization: Bearer $KINKO_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1001" \
  -d '{
    "amount_cents": 12990,
    "description": "Order #1001",
    "external_reference": "ord_1001",
    "expires_in": 3600,
    "metadata": { "customer_id": "c_42" }
  }'
```

| Field | Required | Notes |
| --- | --- | --- |
| `amount_cents` | yes | Positive integer, in the ledger currency (`KINKO_CURRENCY`, default USD) |
| `description` | yes | Up to 140 chars, shown to the payer |
| `external_reference` | no | Your own id (up to 100 chars) |
| `expires_in` | no | Seconds, default 86400 (24 h), clamped to 5 min … 30 days |
| `metadata` | no | Up to 20 string key/values, returned as-is |
| `max_installments` | no | 0 to 12, accepts the Kinko credit card. Default: the merchant's setting (0 at first) |
| `interest_free_installments` | no | Who pays for the installments: `true` nobody, `false` the customer (1% a month) |

Response `201`:

```json
{
  "id": "37ec22c2-b97a-4adf-aaf0-64f69e473279",
  "object": "payment_request",
  "code": "KNK189Z1N3XGHP23ADCXRXP4HP9G",
  "status": "pending",
  "amount_cents": 12990,
  "fee_cents": 0,
  "currency": "USD",
  "description": "Order #1001",
  "external_reference": "ord_1001",
  "metadata": { "customer_id": "c_42" },
  "expires_at": "2026-11-07T02:40:00Z",
  "paid_at": null,
  "canceled_at": null,
  "payer": null,
  "created_at": "2026-11-07T01:40:00Z"
}
```

**Idempotency.** Send an `Idempotency-Key` header (unique per charge on your side).
Retrying with the same key returns the original charge (`200`) instead of creating
a new one. Reusing a key with a different amount, description, currency or
reference returns `409`.

**Showing the charge to your customer.** Display `code` (grouping it by 4 helps:
`KNK1 89Z1 N3XG …`) and/or the QR code at
`GET /api/v1/payment_requests/:code/qr` (public SVG). The code points to the charge
stored at Kinko. It does not contain the amount or the payee, so editing it cannot
change what is paid. A mistyped code fails its checksum and is rejected.

### Read, list, cancel

```bash
curl $KINKO/api/v1/merchant/payment_requests/$ID -H "Authorization: Bearer $KINKO_API_KEY"
curl "$KINKO/api/v1/merchant/payment_requests?status=paid&limit=20&offset=0" -H "Authorization: Bearer $KINKO_API_KEY"
curl -X POST $KINKO/api/v1/merchant/payment_requests/$ID/cancel -H "Authorization: Bearer $KINKO_API_KEY"
```

* `status` filter: `pending`, `paid`, `canceled` or `expired`. `limit` is 1 to 100, default 20.
* Only `pending` charges can be canceled (`422` otherwise).

### Status lifecycle

```
pending ──paid by a Kinko user──▶ paid
   │
   ├──merchant cancels──────────▶ canceled
   └──expires_at reached────────▶ expired
```

A pending charge past `expires_at` is reported and treated as `expired` right away.
A background job (`ExpirePaymentRequestsJob`, every 5 minutes) persists the change
and sends the webhook.

## Kinko credit card

How a store uses it is in the [integration guide](../../docs/integrating-kinko.md#311-accept-the-kinko-credit-card-in-installments).
This is how it works inside. The numbers live in `Credit::Terms`.

**Authorization** (`CardAuthorization`): no card number exists anywhere. The checkout page asks for an account number
(`Credit::RequestCardAuthorization`), the customer's app shows a single-use code, the page sends it back
(`Credit::VerifyAuthorizationCode`), and the owner's session approves (`Credit::DecideAuthorization`), which settles. The
code is an HMAC of the authorization id, never stored; it lasts 1 minute and allows 5 attempts. An account gets at most
5 requests in 10 minutes. `POST /payment_requests/:code/pay` never charges a card.

**Ledger.** Each customer's card is an account (`kind: credit_card`) whose balance is minus what they owe.

| Movement | Debit | Credit | `transaction_id` |
| --- | --- | --- | --- |
| Sale | card | store | charge id |
| Card fee, 5% | store | revenue | `fee:<charge id>` |
| Installment interest | card | revenue | `interest:<charge id>` |
| Invoice payment | checking | card | new UUID |
| Refund | store | card | refund id |
| Late fee, 2% once | card | revenue | `late-fee:<invoice id>` |
| Overdue interest, daily | card | revenue | `invoice-interest:<invoice id>:<date>` |
| Overdraft interest, daily | checking | revenue | `overdraft-interest:<account id>:<date>` |

**Invoices** only say when each part of the card debt is due. The sum of what is outstanding on all invoices always equals
the card's ledger debt (specs check it).

**Calendar** (`CreditDailyJob`, hourly in production, `bin/rails credit:daily` in development; UTC dates):

| When | What |
| --- | --- |
| 7 days before the due date | The invoice closes; new purchases go to the next one |
| Due date | Automatic debit, if on: all or nothing, from the balance plus the overdraft |
| Day after | Unpaid: 2% late fee, card blocked, 1% a month by the day on the unpaid purchases |
| Negative balance, days 1 to 15 | Free |
| From day 16 | 1% a month by the day |
| 30 days of either debt | Account blocked: it only receives money, and the whole card balance is due |

**Settlement** (`Credit::SettleDebt`) runs in the transaction of any money that enters a checking account: the negative
balance first, then overdue invoices, and the rest stays. Blocks lift by themselves when the debt is paid.

## Payouts

`POST /api/v1/merchant/payouts` sends money from the merchant's balance to another Kinko
account, for example a marketplace paying a seller. Request and response fields are in the
[integration guide](../../docs/integrating-kinko.md#34-pay-out-a-seller).

* **One transaction.** `Payments::CreatePayout` locks both accounts, then writes the payout,
  its two ledger entries (`transaction_id` = payout id) and the webhook outbox row.
* **`Idempotency-Key` is required.** A retry returns the payout already paid; different
  parameters return `409 idempotency_conflict`.
* **Too little balance:** `422 insufficient_funds`. The payout is saved as `failed`, without
  ledger entries, and `payout.failed` is sent once. The same key retries that same payout.
* **Test keys** create `paid` payouts without checking the balance or touching the ledger.

## Webhooks

Set your endpoint in the dashboard or with
`PUT /api/v1/merchant/webhook_endpoint {"url": "https://…"}` (dashboard session only).
The **signing secret** (`kinko_whsec_…`) is returned in full only when the endpoint is
created and when you rotate it (`POST /api/v1/merchant/webhook_endpoint/rotate_secret`);
`GET` shows it masked. After a rotation the previous secret keeps signing for 24 hours
too (see below). `DELETE` disables delivery.

Only public `https` URLs are accepted. URLs that resolve to private, loopback,
link-local, CGNAT or other reserved addresses are rejected when you save them. Before
each delivery the host is resolved again and the connection goes to that checked
address (no DNS rebinding). In development, `http` and local hosts such as
`host.docker.internal` are allowed so you can point Kinko at an app on your machine.

Every delivery is listed in the dashboard (**Merchant → API keys & webhooks**) with its
payload, attempts and your server's response code, and can be sent again
(`POST /api/v1/merchant/webhook_deliveries/:id/redeliver`).

### Events

`payment_request.paid`, `payment_request.canceled`, `payment_request.expired`,
`payment_request.refunded`, `payout.paid`, `payout.failed`

```http
POST /your/webhook HTTP/1.1
Content-Type: application/json
User-Agent: Kinko-Webhooks/1.0
Kinko-Event-Id: evt_9ddcd2af-efab-4aed-b1c5-c0341f470a85
Kinko-Signature: t=1794015623,v1=5f2b…

{
  "id": "evt_9ddcd2af-efab-4aed-b1c5-c0341f470a85",
  "object": "event",
  "type": "payment_request.paid",
  "livemode": true,
  "created_at": "2026-11-07T01:40:23Z",
  "data": { "id": "37ec22c2-…", "object": "payment_request", "status": "paid", "payer": { "account_uuid": "…", "name": "…" }, … }
}
```

* `data` is the same object the API returns for the charge (or the payout, for `payout.*`).
* Answer with any `2xx` within 5 seconds. Other responses, timeouts and network
  errors are retried after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h and 24 h (with a
  little jitter): 8 attempts over about 45 hours. After that the delivery is marked
  `failed`; you can still resend it from the dashboard.
* Deliveries can arrive more than once. Use `Kinko-Event-Id` (or `data.id` + `type`)
  to process each event only once.
* A webhook is only sent once the payment is committed. A rolled-back payment never
  produces one.

### Verifying the signature

`Kinko-Signature` is `t=<unix time>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`,
the same scheme as Stripe. Compute the HMAC over the **raw** request body with your
signing secret, compare it in constant time, and reject timestamps more than
5 minutes old. For 24 hours after a secret rotation the header carries **two** `v1`
values (new and previous secret): accept the event if any of them matches.

Ruby:

```ruby
def valid_kinko_signature?(raw_body, header, secret, tolerance: 300)
  pairs = header.to_s.split(",").filter_map { |kv| kv.strip.split("=", 2) if kv.include?("=") }
  t = Integer(pairs.find { |k, _| k == "t" }&.last, exception: false)
  sigs = pairs.filter_map { |k, v| v if k == "v1" }
  return false unless t && sigs.any? && (Time.now.to_i - t).abs <= tolerance

  expected = OpenSSL::HMAC.hexdigest("SHA256", secret, "#{t}.#{raw_body}")
  sigs.any? { |sig| OpenSSL.secure_compare(expected, sig) }
end
```

Node.js:

```js
import crypto from "node:crypto";

export function validKinkoSignature(rawBody, header, secret, tolerance = 300) {
  const pairs = header.split(",").map((kv) => kv.trim().split("="));
  const t = Number(pairs.find(([k]) => k === "t")?.[1]);
  const sigs = pairs.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!Number.isInteger(t) || sigs.length === 0 || Math.abs(Date.now() / 1000 - t) > tolerance) return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"));
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(expected, Buffer.from(s)));
}
```

## Payer side (Kinko users)

| Endpoint | Description |
| --- | --- |
| `GET /api/v1/payment_requests/:code` | Preview: payee, amount, account to be debited, balance, `sufficient_funds`, expiry |
| `POST /api/v1/payment_requests/:code/pay` | Pays from the user's balance, **exactly once** (a repeated click returns the same success) |
| `GET /api/v1/payment_requests/:code/qr` | QR code SVG (public) |

The web app has this flow under **Pay** (`/dashboard/pay`, or `/dashboard/pay?code=…`) and
as the hosted checkout (`/pay/<code>`, the charge's `checkout_url`), and the mobile app
under the **Pay** tab. All of them call these endpoints, so a payment made in any of
them shows up the same everywhere.

## Errors

Every error has the same shape. Match on `code`; `message` is for humans and may change.

```json
{ "error": { "type": "invalid_request_error", "code": "parameter_missing", "message": "Missing parameter: amount_cents", "param": "amount_cents" } }
```

| Status | Codes |
| --- | --- |
| `400` | `parameter_missing` |
| `401` | `authentication_required`, `invalid_api_key`, `invalid_token` |
| `403` | `business_account_required`, `session_required`, `access_blocked` (Kinko blocked your login) |
| `404` | `resource_missing` (not found, another merchant's, or the other mode's), `account_not_found` |
| `409` | `idempotency_conflict`, `already_paid`, `authorization_not_pending` |
| `429` | `too_many_attempts` |
| `422` | `account_blocked`, `card_not_accepted`, `invalid_installments`, `no_credit_card`, `card_unavailable`, `credit_limit_exceeded`, `invalid_authorization_code`, `authorization_expired`, `parameter_invalid`, `validation_failed` (with `details`), `invalid_payment_code`, `expired`, `canceled`, `not_cancelable`, `own_payment_request`, `insufficient_funds`, `test_mode_charge`, `live_mode_charge`, `not_refundable`, `refund_exceeds_amount`, `insufficient_funds_for_refund`, `same_account` |

The full list, with descriptions, is the `ErrorCode` schema in [openapi.yaml](openapi.yaml); a
spec checks it against the codes the code can raise.
