# Backend (Rails API)

This service uses Ruby on Rails and includes a baseline quality and security toolchain.

## Installed development/test stack

- **RSpec** for automated testing
- **FactoryBot** for test data factories
- **SimpleCov** for code coverage reports
- **RuboCop (rails-omakase)** for style and lint checks
- **Brakeman** for static security analysis

## Initial setup commands

Run these commands from the `backend` directory:

```bash
bundle install
bundle exec rails generate rspec:install
```

> Note: In this repository, the equivalent RSpec setup files were created manually to keep the process deterministic in CI.

## Payment gateway

Merchants (business users) can charge Kinko users with copy-and-paste payment
codes and QR codes, integrate with Kinko API keys and receive signed webhooks.
See [docs/payment-gateway.md](docs/payment-gateway.md) for the merchant API and
[../docs/integrating-kinko.md](../docs/integrating-kinko.md) to integrate another app.
The interactive API reference is served at `http://localhost:3000/api-docs`
(OpenAPI 3.1: [docs/openapi.yaml](docs/openapi.yaml), also at `/api-docs/openapi.yaml`
and `/api-docs/openapi.json`); `spec/requests/api_docs_spec.rb` keeps it in step with the
routes, the error codes and the real responses.

## Credit card and overdraft

Limits, invoices, interest and blocks are described in [docs/payment-gateway.md](docs/payment-gateway.md).

- `bin/rails "admin:promote[email]"` makes a user an admin, who can decide credit requests.
- `bin/rails credit:daily` runs the credit calendar now (closes invoices, automatic debit, interest, blocks). Production
  schedules it every hour; development doesn't.

## Staff and loans

- General managers and account managers have their own endpoints, `/api/v1/management` and `/api/v1/portfolio`. Who can do
  what, lending rules and what each number means: [`docs/staff-roles.md`](../docs/staff-roles.md).
- `bin/rails "staff:promote[email,general_manager]"` makes a general manager; `bin/rails "staff:demote[email]"` undoes it.
- `CreditDailyJob` also debits the loan installments of the clients who chose automatic debit.

## Environment variables

Set in `backend/.env` (loaded by `docker-compose.yml`).

| Variable | Required | Description |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | yes | Stripe secret key used to create PaymentIntents. |
| `STRIPE_WEBHOOK_SECRET` | yes | Signing secret used to verify Stripe webhooks (`whsec_…`, also printed by `stripe listen`). |
| `SYSTEM_ACCOUNT_UUID` | yes | UUID of the Kinko system account that mirrors card deposits. |
| `KINKO_CURRENCY` | no (default `USD`) | ISO 4217 currency of the ledger. Accounts reject entries in any other currency, so set it once per environment: changing it later requires migrating existing entries. |
| `KINKO_CHECKOUT_BASE_URL` | no (default `http://localhost:3001`) | Public URL of the web app. Charges get `checkout_url = <this>/pay/<code>`. |
| `KINKO_CORS_ORIGINS` | no | Comma-separated browser origins allowed to call `/api/*`. Development defaults to the Expo web dev server (`http://localhost:8081`, `http://localhost:19006`); elsewhere no origin is allowed unless set. The web app and the native mobile app don't need it. |
| `STRIPE_WEBHOOK_ALLOW_UNSIGNED` | no (default off) | `true` accepts unsigned Stripe webhooks, **development only** (ignored in every other environment). Useful for replaying a payload with `curl`; `stripe listen` signs its events and does not need it. |

## Database schema

`db/schema.rb` is regenerated from your local database on every `db:migrate`. If your database has migrations that are not on your branch (e.g. from another feature branch), the dump will include their tables: discard those hunks (`git checkout -- db/schema.rb` or `git add -p`) instead of committing them.

## Running checks locally

### Tests and coverage

```bash
bundle exec rspec
```

SimpleCov output is generated automatically when specs run:

- Coverage report: `coverage/index.html`

### RuboCop

```bash
bin/rubocop
```

### Brakeman

```bash
bin/brakeman --no-pager
```

## CI/CD quality gates

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs:

1. **Brakeman** security scan and uploads SARIF results to GitHub Code Scanning
2. **RuboCop** lint/style validation
3. **RSpec** test suite

This setup follows current common market practices by combining security scanning, style enforcement, and automated tests on pull requests and pushes to `main`.

## FactoryBot user factory

A `User` factory is available at:

- `spec/factories/users.rb`

Example usage in specs:

```ruby
user = build(:user)
create(:user, email: "custom@example.com")
```
