# Kinko Web

Kinko's web frontend, built with **Next.js 16** (App Router, Cache Components, Tailwind CSS 4).
The UI is in English and uses US formats (USD, `en-US` dates).

## Architecture

The browser never talks to Rails directly. Next.js acts as a **BFF (backend-for-frontend)**:

- **Login** (`src/app/(auth)/login/actions.ts`): a Server Action calls `POST /api/v1/auth/login` and stores the JWT
  in an **httpOnly** cookie (`kinko_token`) that browser JavaScript can't read. No CORS setup is needed on Rails.
- **Authenticated calls** (`src/lib/api.ts`): `authFetch` reads the cookie on the server and sends
  `Authorization: Bearer <jwt>`. If Rails answers 401 (expired/invalid token), the user is sent to
  `/auth/logout?expired=1`, which clears the cookies. Server Actions rethrow that redirect (`unstable_rethrow`).
- **Proxy** (`src/proxy.ts`, formerly "middleware"): optimistic redirects — without a cookie `/dashboard` → `/login`;
  with one, `/login` and `/register` → `/dashboard`.
- Backend endpoints are typed in `src/lib/kinko.ts`.

## Pages

| Route | Description |
| --- | --- |
| `/login` | Log in with email and password |
| `/register` | Personal or business sign-up (`POST /api/v1/auth/register`) |
| `/dashboard` | Balance, 30-day income/expenses, 7/14/30-day chart, latest transactions |
| `/dashboard/statement?month=YYYY-MM` | Monthly statement grouped by day, with totals and month navigation |
| `/dashboard/transfer` | Transfer to another account (UUID); shows your own account number with a copy button |
| `/dashboard/deposit` | Card deposit through the Stripe Payment Element |
| `/dashboard/card` | Kinko credit card and overdraft: request, limits, invoices, early payment, automatic debit, due day, costs |
| `/dashboard/merchant/card` | The store's card settings: maximum installments, with or without interest |
| `/dashboard/admin` | Admins only: credit requests with the 24-month score, decisions and limits (Rails answers 404 to everyone else) |
| `/dashboard/loans` | Ask for a loan, read and accept an offer, pay installments |
| `/dashboard/portfolio` | Account managers: their clients, requests, follow-ups and collections |
| `/dashboard/management` | General managers: the bank in numbers, approvals, team, clients, blocked logins and activity |
| `/pay/<code>` | Hosted checkout: Kinko account, or Kinko credit card confirmed in the customer's Kinko session |

What each staff role can do is in [`docs/staff-roles.md`](../docs/staff-roles.md).

Dates and times are shown in **UTC** to match how the backend buckets months (see `src/lib/format.ts`).

### Card payments on the checkout

The customer never types card data. `/pay/<code>` asks for the account number and the installments, then for a
single-use code shown in the customer's Kinko app or in any `/dashboard` page (`CardAuthorizationPrompt`), and waits for
their yes or no there. The browser only talks to this app: both sides poll route handlers (`/api/checkout/…`,
`/api/card-authorizations`) that call Rails from the server.

### Deposits (Stripe)

1. The Next server calls `POST /api/v1/deposits`; Rails creates the PaymentIntent.
2. The browser confirms the card with the Payment Element (`@stripe/react-stripe-js`).
3. **The ledger is only credited by the backend's `payment_intent.succeeded` webhook**, which is idempotent per
   Stripe event. The page explains that the balance updates once Stripe confirms.

Requires `STRIPE_PUBLISHABLE_KEY` on the frontend and `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` on the backend.
In development, forward webhooks with `stripe listen --forward-to localhost:3000/api/v1/webhooks/stripe`.

## Running locally

```bash
cp .env.example .env.local   # API_BASE_URL=http://localhost:3000
npm install
npm run dev                  # http://localhost:3001
```

`KINKO_PUBLIC_API_URL` (default `http://localhost:3000`) is the API URL that the public developer portal
(`/developers`) shows and links to (`/api-docs`). `API_BASE_URL` is the URL the web server itself uses to reach
the API (`http://backend:3000` inside Docker).

Checks (same as CI): `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

`npm test` runs Vitest and fails below 100% coverage of the areas listed in `vitest.config.mts`. Pages are rendered with a
fake of the Rails API at the network level (`test/api.ts`), so the tests also prove which addresses are called and with
what. When you work on an area that is not in the list, test it and add it; never remove one.

With Docker, from the monorepo root: `docker compose up` (web on `:3001`, backend on `:3000`).

Seed users (`bin/rails db:seed` in the backend) use the password `password123`, e.g. `admin@kinko.com`. Staff: `general.manager@kinko.com`
and `ana.manager@kinko.com` (development only).
`bin/rails runner create_user_with_transactions.rb` creates `test_with_balance@kinko.com` with sample entries.

## Visual identity

The theme follows the mobile app and the official logo. Tokens live in `src/app/globals.css` (`@theme`) and become
Tailwind classes (`bg-kinko`, `text-income`, …):

| Token | Color | Source / usage |
| --- | --- | --- |
| `kinko-logo` | `#F52F35` | The "K" square in the logo |
| `kinko` | `#D01C1C` | Primary red ("Kinko!", buttons, loaders) |
| `kinko-light` → `kinko-dark` | `#FF3B3B` → `#B30000` | Login button / balance card gradient |
| `kinko-accent` | `#FF3B30` | Active filters, expenses line |
| `ink` | `#1F212A` | "KINKO" wordmark |
| `income` / `credit` | `#57A773` / `#16A34A` | Income (chart / statement) |
| `debit` | `#DC2626` | Expenses in the statement |
| `surface` / `chip` | `#F5F5F5` / `#EEEEEE` | Screen background / inactive filters |

Font: **Roboto** (same as the app). Assets in `public/` come from `kinko-mobile/assets/images/`
(`logo.png`, `bglogin.png` converted to JPG; `kinko-mark.png` and the favicon are the "K" cropped from the logo).
