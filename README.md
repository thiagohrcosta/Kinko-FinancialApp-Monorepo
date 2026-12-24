# KINKO — Ledger-Driven Fintech (Stripe-Powered Digital Banking Simulation)
<img width="1536" height="1024" alt="image" src="https://github.com/user-attachments/assets/3558d184-3c8e-43a0-a7b6-6fb9ae41690e" />

**KINKO is a ledger-first digital bank and payment gateway**: every movement of money lives in its own immutable,
double-entry ledger, and any product can plug it in as a payment method.

## Why Kinko exists

Producing software has become cheap, and so has acquiring knowledge. What remains valuable is the technical judgment
to turn a CEO's idea into a working system: gathering solid requirements, making conscious architecture and software
design choices, and knowing which rules can never be broken. In an AI-first world, a software engineer is above all a
**product engineer**, able to talk to every area of the company and deliver fast, precise solutions.

Kinko is that idea put into practice. It began as a system coded 100% by hand. Today's market demands speed, security
and plug-and-play solutions, so the project evolved with it, while its foundation stayed the same: the financial
principles that do not change, applied to real problems of today.

| What the market demands | How Kinko answers |
| --- | --- |
| **Speed** | AI agents work under written rules ([AGENTS.md](AGENTS.md)), and every change goes through a pull request and automated checks |
| **Security** | Immutable double-entry ledger, idempotent payments, signed webhooks, API keys stored only as digests |
| **Plug and play** | A REST API, a hosted checkout and webhooks, so a business can accept Kinko [like any other gateway](#kinko-payments-the-payment-gateway) |

## Project Overview

**KINKO** is a full-stack fintech platform composed of:

• A Rails-based financial engine exposing a secure REST API (`backend/`)
• A cross-platform mobile application built with React Native (`kinko-mobile/`)
• A web application built with Next.js (`web/`) — see [web/README.md](web/README.md)

The system simulates the core architecture of a modern digital bank, implementing real financial domain principles rather than simplistic balance tracking.

Instead of storing mutable balances, KINKO operates on a ledger-first accounting model using double-entry bookkeeping. All monetary movements are recorded as immutable entries, and balances are derived mathematically from the ledger.

Stripe is used as the external payment processor, while KINKO maintains its own internal financial accounting engine.

**KINKO is also a payment gateway.** Kinko users pay each other and pay businesses with a one-time payment code or a
QR code, and **any third-party product can accept Kinko as a payment method**, the same way it would integrate
Stripe, Pagar.me or Vindi: create a charge from its server, send the customer to Kinko's hosted checkout, and receive
a signed webhook when the charge is paid. See [Kinko Payments: the payment gateway](#kinko-payments-the-payment-gateway).

This project was designed to demonstrate deep understanding of:

• Financial domain modeling
• Ledger systems
• Contract-driven obligations
• Secure payment orchestration
• Domain-driven design
• Backend architecture for fintech systems
• Payment gateway design (API keys, hosted checkout, signed webhooks, idempotency, refunds)

---

## Web dashboard

![Kinko web dashboard: layered sakura scene with parallax, animated balances, cash-flow chart and ledger insights](docs/screenshots/web/dashboard.gif)

The user dashboard of the Next.js app (`http://localhost:3001/dashboard`, shown above for the business account
**Demo Owner**). Every customer, individual or business, lands on this screen after logging in, and every number
on it comes from the account's ledger:

| Area | What it shows |
| --- | --- |
| **Hero** | A greeting over a layered Japanese scene (Mount Fuji, a swaying sakura branch and falling petals) that follows the pointer in parallax |
| **Balance and spending** | Available balance, money received and spent in the last 30 days, and the share of income spent. Amounts count up on load and can be hidden with the eye button |
| **Kinko account card** | The account number (masked) with a copy button, to receive transfers |
| **Cash flow** | Income and expenses per day for 7, 14 or 30 days, with a tooltip per day |
| **Insights** | Computed from the account's own entries: what was kept, spending as a share of income, the largest expense |
| **Quick actions** | Transfer, Pay (payment code or QR), Deposit (card, via Stripe) and Statement |
| **Latest transactions** | The last entries with category icons; "View all" opens the monthly statement |
| **Kinko Payments banner** | Individuals: how to pay stores with Kinko. Businesses: create a charge and open the developer docs |

**Business accounts** see the same dashboard plus a *Business* section in the sidebar and two extra quick actions:
**Charges** (create and follow payment requests, refunds) and **API & webhooks** (API keys and webhook endpoints).
All motion is switched off for users who prefer reduced motion.

Demo logins (after `docker compose up`; the password for both is `password123`):

| Account | Email |
| --- | --- |
| Individual (Dana Buyer) | `demo-buyer@example.com` |
| Business (Demo Owner, "Acme Store") | `demo-store@example.com` |

---

## Kinko Payments: the payment gateway

Kinko started as a digital wallet: users deposit with a card (Stripe), transfer to each other and see a statement.
It is now also a **payment gateway**. A business opens a Kinko business account, gets API keys and charges its own
customers inside its own product (an online store, a SaaS, a booking site…), while every movement of money stays in
Kinko's double-entry ledger.

| Who | What they can do |
| --- | --- |
| **Kinko users** (web and mobile app) | Pay a charge by pasting its payment code or scanning its QR code, or on the hosted checkout page; see it in their statement |
| **Businesses** (dashboard) | Create charges and share the code, QR code or checkout link; follow, cancel and refund them; manage API keys and webhooks |
| **Third-party products** (REST API) | Integrate Kinko server-to-server: create charges, redirect customers to the hosted checkout, receive webhooks, reconcile and refund |

### How a payment works

```mermaid
sequenceDiagram
    participant S as Store backend
    participant K as Kinko API
    participant C as Customer
    participant W as Kinko web / mobile
    S->>K: POST /api/v1/merchant/payment_requests (API key, Idempotency-Key)
    K-->>S: 201 {id, code, checkout_url, status: "pending"}
    S->>C: redirect to checkout_url (or show the code / QR code)
    C->>W: log in to Kinko and confirm
    W->>K: POST /api/v1/payment_requests/:code/pay
    K->>K: one DB transaction: lock both accounts, debit customer, credit merchant, mark paid
    K-->>S: webhook payment_request.paid (HMAC-signed, retried until 2xx)
    W-->>C: redirect to success_url?payment_request=<id>
```

1. **The business creates a charge** (`payment_request`) from its server with a secret API key: amount, description,
   its own order id (`external_reference`), optional metadata, expiry and redirect URLs.
2. **Kinko returns a one-time payment code** (`KNK1 …`, with a QR code) **and a hosted checkout URL**
   (`/pay/<code>` in the web app).
3. **The customer pays with their Kinko balance**: on the hosted checkout (they log in and come back to it), or by
   pasting the code / scanning the QR code under **Pay** in the web or mobile app. The preview shows who gets paid,
   how much, which account is debited and whether the balance is enough.
4. **Kinko settles the payment in the ledger**: inside one database transaction both accounts are locked, the customer
   is debited and the merchant credited (double entry, shared transaction id) and the charge is marked `paid`.
   A charge can be paid only once, even with concurrent requests or repeated clicks.
5. **Kinko notifies the business** with a signed `payment_request.paid` webhook and redirects the customer to the
   store's `success_url`. The store fulfills the order from the webhook, never from the redirect alone.

Charge lifecycle: `pending` → `paid` | `canceled` | `expired`. A paid charge can be refunded in full or in parts
(`payment_request.refunded`), which moves the money back from the merchant to the customer in the ledger.

### What was built

**Merchant API** (Rails, `/api/v1/merchant/*`)

| Endpoint | Purpose |
| --- | --- |
| `POST /payment_requests` | Create a charge (idempotent with `Idempotency-Key`) |
| `GET /payment_requests`, `GET /payment_requests/:id` | List (filter by `status`, `updated_since` for reconciliation) and retrieve |
| `POST /payment_requests/:id/cancel` | Cancel a pending charge |
| `POST /payment_requests/:id/refunds`, `GET …/refunds` | Full or partial refunds (idempotent) |
| `POST /payment_requests/:id/simulate_payment` | Pay a **test** charge without moving money |
| `POST /api_keys`, `DELETE /api_keys/:id` | Live and test secret keys (dashboard session only) |
| `PUT /webhook_endpoint`, `POST /webhook_endpoint/rotate_secret` | Webhook URL and signing secret (dashboard session only) |
| `POST /webhook_deliveries/:id/redeliver` | Send a webhook again |

**Payer and checkout API**: `GET /api/v1/payment_requests/:code` (preview), `POST /api/v1/payment_requests/:code/pay`,
`GET /api/v1/payment_requests/:code/qr` (SVG) and the public `GET /api/v1/checkout/:code`.

**Gateway features**

* **Live and test mode.** `kinko_sk_live_…` and `kinko_sk_test_…` keys. Test charges are isolated from live data, can
  be paid with a "Simulate payment" button or API call, send real webhooks (`livemode: false`) and never touch the
  ledger, so a whole integration can be built safely.
* **Hosted checkout.** `checkout_url`, plus `success_url` / `cancel_url` redirects (https only outside development).
* **Webhooks.** Events `payment_request.paid`, `.canceled`, `.expired`, `.refunded`. Stripe-style signature
  `Kinko-Signature: t=…,v1=HMAC-SHA256(t.body)`, an outbox written in the same transaction as the payment (a rolled-back
  payment never produces a webhook), retries after 1 min, 5 min, 30 min, 2 h, 6 h, 12 h and 24 h, manual resend, secret
  rotation with a 24-hour dual signature, and every delivery visible with its payload in the dashboard.
* **Idempotency.** Creates and refunds accept an `Idempotency-Key`; a retry returns the original object, the same key
  with different parameters returns `409 idempotency_conflict` (request fingerprinting).
* **Machine-readable errors.** `{ "error": { "type", "code", "message", "param" } }` with a stable `code` for every
  case (`insufficient_funds`, `expired`, `refund_exceeds_amount`, …).
* **Reconciliation.** `?updated_since=` lists every charge that changed since a given time.

**Security**

* API keys are shown once and stored only as SHA-256 digests; they can be revoked instantly.
* API keys cannot create keys or change the webhook URL (dashboard session only), so a leaked key cannot take over
  the account.
* Webhook URLs must resolve to public addresses (SSRF protection); the address is checked again before each delivery
  and the connection is pinned to it (no DNS rebinding).
* Every payment and refund runs in a single transaction with row locks; concurrency specs pay and refund the same
  charge from parallel threads and check the ledger stays consistent.

**Clients**

* **Kinko credit card and overdraft:** stores can accept up to 12 installments and receive 95% at once; the customer
  confirms each purchase in their Kinko app and never types a card number.
* **Web (Next.js):** hosted checkout (`/pay/<code>`), a Pay page with code and QR support, a merchant area (charges,
  live/test toggle, refunds, API keys, webhook deliveries) and a public **developer portal**.
* **Mobile (React Native / Expo):** a Pay tab that previews and pays a charge by code, and card purchase authorization; the balance and statement match
  the web app for the same account, because both read the same ledger API.

### Documentation for integrators

| Where | What |
| --- | --- |
| **Developer portal**: `http://localhost:3001/developers` | Quickstart, payment flow, authentication, charges, checkout, webhook verification (Node.js and Ruby), idempotency, test mode, refunds, error codes, going-live checklist |
| **Interactive API reference**: `http://localhost:3000/api-docs` | Every endpoint, schema and error. Paste a test key and send real requests from the page; code samples in curl, Node.js, Ruby, Python, PHP… |
| **OpenAPI 3.1**: [backend/docs/openapi.yaml](backend/docs/openapi.yaml) (also served at `/api-docs/openapi.yaml` and `.json`) | Import it into Postman or Insomnia, or generate a client. A spec suite validates it against the real routes, error codes and responses, so it cannot drift from the code |
| **Integration guide**: [docs/integrating-kinko.md](docs/integrating-kinko.md) | Step by step for another application: credentials, create a charge and redirect, receive and verify webhooks, refunds, test mode, errors |
| **Gateway reference**: [backend/docs/payment-gateway.md](backend/docs/payment-gateway.md) | Exact behavior: authentication rules, lifecycle, webhook delivery and signatures, errors |

### Interactive API reference

![Kinko interactive API reference: the Charges section, Create a charge and List charges with request samples and responses](docs/screenshots/payment-gateway/api-docs.gif)

**Address:** `http://localhost:3000/api-docs` (served by the Rails API; in production, `https://<your-api-host>/api-docs`).
The raw spec is at `/api-docs/openapi.yaml` and `/api-docs/openapi.json`.

**What is in it:** the Kinko Payments API, generated from [backend/docs/openapi.yaml](backend/docs/openapi.yaml)
and branded with the Kinko identity:

- **Introduction**: authentication, test mode, idempotency, the error shape and a "Try it now" walkthrough.
- **Charges**: create, list, retrieve and cancel a charge, plus the public QR code of a payment code.
- **Refunds**, **Test mode** (simulate a payment), **Checkout** and **Payer** (the hosted checkout and paying with Kinko).
- **Dashboard** and **Webhooks**: webhook endpoints, deliveries, redelivery, secret rotation and the event payloads.
- **Models**: every schema, including the error object and its codes.

Every operation lists its parameters, body and responses, with request samples in curl, Node.js, Ruby, Python,
PHP and more, and a **Test Request** button that sends a real call from the page.

**Who can access it:** reading the reference is public: anyone with the link, no login needed. *Calling* the API
needs a secret key, and only **business accounts** can create keys. A request with no key or a revoked key gets `401`
(`authentication_required` / `invalid_api_key`); an individual account calling the merchant API gets `403`
(`business_account_required`).

**How to create an API key:**

1. Log in to the web app with a business account (or register one at `http://localhost:3001/register`, choosing
   *Business*).
2. Open **API & webhooks** in the sidebar (`/dashboard/merchant/developers`).
3. Give the key a name, choose **Test** (`kinko_sk_test_…`, never moves money) or **Live** (`kinko_sk_live_…`),
   and click **Create key**.
4. **Copy the key right away: it is shown only once.** Kinko stores only a SHA-256 digest of it. A lost key
   cannot be recovered: revoke it and create a new one.
5. Send it from your server as `Authorization: Bearer <key>`, or paste it under **Authentication** in
   `/api-docs` to try requests from the browser (it stays in that browser only).

Keys can be created and revoked only from a logged-in dashboard session, never with another API key, so a leaked
key cannot mint new ones. Never put a secret key in a browser or a mobile app in production.

### Try it in 5 minutes

```bash
cp backend/.env.example backend/.env
docker compose up          # API :3000 · web :3001 (first boot prepares the database)
```

1. Register a **business** account at `http://localhost:3001/register`.
2. **Merchant → API keys & webhooks**: create a **Test** key.
3. Create a charge:

   ```bash
   curl -X POST http://localhost:3000/api/v1/merchant/payment_requests \
     -H "Authorization: Bearer $KINKO_TEST_KEY" -H "Content-Type: application/json" \
     -H "Idempotency-Key: order-1001" \
     -d '{"amount_cents": 4990, "description": "Order #1001", "external_reference": "1001",
          "success_url": "http://localhost:4000/thanks", "cancel_url": "http://localhost:4000/cart"}'
   ```

4. Open the `checkout_url` from the response and click **Simulate successful payment**: you land on the
   `success_url`, and the webhook appears in the dashboard with its payload.

Or skip curl: open `http://localhost:3000/api-docs`, paste the test key and send the request from the page.

### Quality

* Backend: RSpec (requests, domain, jobs, concurrency), RuboCop and Brakeman in CI.
* Web: ESLint, TypeScript, unit tests and the production build in CI. Mobile: ESLint, TypeScript and Jest in CI.

