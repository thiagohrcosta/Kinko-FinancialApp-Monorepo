# AGENTS.md — the law of this repository

Every agent (Claude Code, Codex, Cursor, Copilot, or any other) reads this file before starting work in this
repository. It records what Kinko is and the rules that do not change. When a task conflicts with a rule here,
the rule wins: stop and ask the person instead of working around it.

**Order of authority:** this file, then `CLAUDE.md` (what applies to Claude Code alone; it imports this file), then
nested instruction files such as `web/AGENTS.md`. A lower file may add rules, never relax or contradict one written
here. Keep all shared rules **here**, not in `CLAUDE.md`, so every agent reads the same law.

This file only holds what is permanent. Anything with an expiry date (current tasks, versions in flight, TODOs,
known bugs, metrics) belongs in issues, pull requests or `docs/`, never here. If existing code contradicts a rule
in this file, the code is wrong: do not copy it as a pattern, report it.

---

## 1. What Kinko is

Kinko is a **ledger-first digital bank and payment gateway**.

- Users deposit with a card (Stripe), transfer to each other, pay businesses with a payment code, a QR code or a
  hosted checkout, and see a statement.
- Approved customers get a **Kinko credit card** (installments, monthly invoices) and an **overdraft** on their
  account. Kinko is the lender: fees and interest are movements in the ledger like any other.
- Businesses create charges, receive signed webhooks, manage API keys, refund payments and pay out to other Kinko
  accounts, the same way they would integrate any payment gateway.
- Stripe is only the external card processor. **Kinko keeps its own accounting**: every movement of money lives in
  Kinko's double-entry ledger.

### Why it exists

Kinko was born as a digital wallet and grew into a gateway. It exists to show how the core of a real bank is built:
most demo wallets store a balance and edit it, and a bug there silently creates or destroys money. Kinko derives
every balance from immutable entries, so any cent can be explained by the movements that produced it.

It runs as a simulation (Stripe test mode, demo accounts), but it is **built to the standard of a real bank, where
errors are not tolerated**. "It is only a demo" never justifies a shortcut.

### Principles

When two solutions are possible, choose by this order:

1. **Correct before fast or convenient.** Refuse an operation rather than settle it in doubt.
2. **Explainable.** Every cent traces back to a ledger movement, and every movement to its cause.
3. **Fail loudly.** Never swallow an error on a money path: roll back and let the caller or Stripe retry. A payment
   that is lost silently is worse than one that fails.
4. **Safe to repeat.** Clicks, retries and webhooks arrive twice; the second time must change nothing.
5. **Guard twice.** The code enforces an invariant and the database (constraint, unique index) enforces it again.

### Who depends on it

- **Third-party products integrate with the merchant API**, so it is a public contract. Endpoints, fields, error
  `code`s, webhook events and signatures do not change incompatibly. An API change updates
  `backend/docs/openapi.yaml` and the integration guides in the same pull request.
- **Web and mobile are two views of the same account.** Both read the same API and must show the same balance and
  statement. A financial rule implemented only in a client does not exist: it belongs in the backend.
- **The product is international:** interface in English, US formats, dates shown in UTC (the backend groups
  statements by UTC month). Each environment has one ledger currency (`KINKO_CURRENCY`); currencies never mix.

### Vocabulary

| Term | Meaning |
| --- | --- |
| Charge | What the product and docs call a `payment_request` in the code and API |
| Payment code (`KNK1…`) | A pointer to a charge plus a checksum. It never carries the amount or the payee |
| Merchant | A **business** user; only business accounts can use the merchant API |
| Payout | A merchant sending its balance to another Kinko account, not a withdrawal to an outside bank |
| Live / test mode (`livemode`) | Kinko's own modes, set by the API key; unrelated to Stripe's test mode |
| System account (`SYSTEM_ACCOUNT_UUID`) | Kinko's own account, the counterparty of card deposits. Created by the seeds; without it no deposit can settle |
| Checking account | The customer's bank account. Its balance goes below zero only within an approved overdraft limit, or when Kinko charges interest or fees |
| Card account | The ledger side of a credit card. Its balance is minus what the customer owes on the card |
| Revenue account (`Account.revenue`) | What Kinko earns: card fees, interest and late fees. There is only one, created by the seeds |
| Overdraft | How far below zero a checking account may go. An admin approves the limit; a limit is configuration, never a balance |
| `Accounts::Account` / `Account` | The domain object that decides (`app/domain`) / the database record |

## 2. Repository layout

| Path | What it is |
| --- | --- |
| `backend/` | Rails API: the financial engine and the single source of truth (PostgreSQL) |
| `web/` | Next.js app: customer dashboard, merchant area, hosted checkout (`/pay/<code>`), developer portal |
| `kinko-mobile/` | React Native / Expo app for customers |
| `docs/` | Integration guides and screenshots |
| `.github/workflows/` | CI: one workflow per app (`backend.yml`, `web.yml`, `mobile.yml`) |
| `docker-compose.yml` | Local stack: `backend` (port 3000), `web` (port 3001), `db` (PostgreSQL) |
| `.agents/skills/` | Agent skills installed with `npx skills add` (tracked in `skills-lock.json`) |
| `.claude/skills/` | Links to `.agents/skills/` so Claude Code finds the same skills |

Nested instruction files apply on top of this one inside their folder (for example `web/AGENTS.md`, written by
Next.js). They may add rules for their app; they never relax a rule written here.

## 3. Immutable domain rules

These are the foundations of the product. No change may break them.

1. **The ledger is the truth.** Balances are never stored as a mutable number: they are always derived from ledger
   entries. Never add a "balance" column, cache that becomes authoritative, or shortcut that edits a balance.
2. **Double entry, always.** Every movement of money writes balanced entries (one debit, one credit) that share a
   transaction id, in **one database transaction**, with row locks on the accounts involved.
3. **Ledger entries are immutable.** They are never updated or deleted. A correction or refund is a new, opposite
   movement.
4. **Money is integer cents.** Amounts travel and are stored as integer cents (`amount_cents`). Never use floats for
   money arithmetic; convert to a decimal value only to display it.
5. **Only the backend moves money.** Clients (web, mobile, third parties) ask; the Rails API validates and settles.
   A card deposit is credited only when Stripe confirms it via webhook, never because a browser said so.
6. **A charge is paid at most once**, even under concurrent requests or repeated clicks. Creates and refunds honour
   `Idempotency-Key`: a retry returns the original result; the same key with different parameters is a conflict.
7. **Test mode never touches the ledger.** Test charges (`kinko_sk_test_…`) are isolated from live data and never
   move real money.
8. **Webhooks are signed and come from an outbox** written in the same transaction as the payment, so a rolled-back
   payment never produces a webhook.

### How the ledger enforces them

These decisions look like details in the code. They are deliberate; do not "simplify" them.

- **Sign convention:** `amount_cents` is always positive and the direction comes from `entry_type`. Entries are
  written from the account holder's side: a `credit` raises the balance, a `debit` lowers it.
- **One door:** money moves only through `AccountRepository.with_locked`, which locks the accounts and only then reads
  the balance. Never create a `LedgerEntry` directly in application code.
- **Lock order:** the charge first, then the accounts in id order. Another order can deadlock. A payout locks the
  accounts before inserting its row, because the insert itself takes a lock on them.
- **Both legs share a `transaction_id`:** the `public_id` of the charge, refund or payout, or a new UUID for a
  transfer, a deposit or an invoice payment. What Kinko charges or gives back is a separate movement whose id is a
  prefix plus its cause (`fee:…`, `interest:…`, `late-fee:…`, `overdraft-interest:<account>:<day>`), so running the
  daily job again cannot charge twice. The Stripe PaymentIntent id is kept as `reference`. Both are unique per account
  in the database, so the same movement cannot be written twice even if the code has a bug.
- **Who may go below zero:** `debit!` refuses to pass the balance plus the credit limit, and a blocked account has no
  credit. `allow_negative` is only for the system account and for fees and interest (charged or returned), never for
  money a customer or merchant decides to spend.
- **A card purchase never touches the checking account**, and its refund goes back to the card: refunding it to the
  checking account would turn credit into cash.
- **Money entering a checking account pays overdue card debt first** (`Credit::SettleDebt`), in the same transaction.
- **Stripe events are claimed in the transaction that applies them** (`WebhookEvent.process_once`), so a failure
  releases the claim and Stripe's retry is processed.
- **A refusal that must be recorded** (an expired charge, a failed payout) is committed first and raised after the
  transaction; raising inside it would erase the record and its webhook.
- **External effects wait for the commit:** notifications and webhook sending never run inside an open transaction,
  and their failure never undoes a payment.

## 4. Immutable security rules

1. Secrets are never committed (`.env`, keys, credentials). Use environment variables and the `.env.example` files.
2. API keys are shown once and stored only as digests. API keys cannot manage other keys or webhooks.
3. Webhook URLs must resolve to public addresses (SSRF protection).
4. The web app is a **BFF**: the browser never calls Rails directly with a token. The JWT lives in an `httpOnly`
   cookie and server code (`web/src/lib/api.ts`) attaches it. Never expose the token to client components.
5. Redirect targets are validated (`safeInternalPath`, `safeExternalUrl`); never redirect to a raw user-supplied URL.
6. Errors returned by the API keep the machine-readable shape `{ "error": { "type", "code", "message", "param" } }`.
7. The repository is public: code, issues, pull requests and logs pasted into them are visible to anyone. Never include
   secrets or personal data, and report an exploitable vulnerability to the owner in private, not in an issue.
8. A store fulfils an order from the signed webhook or an API read, never from the browser reaching `success_url`.
   Documentation and examples must teach it that way.

## 5. CI/CD: what happens if a rule is broken

`main` is protected by a GitHub ruleset with no bypass: it cannot be pushed to directly, force-pushed or deleted,
and every change reaches it through a pull request whose required checks are green.

Every push and pull request runs the checks below. Treat **every** one of them as blocking, required on GitHub or
not: **a red check means the change does not merge.** Do not push
code you have not checked locally, do not weaken a check to make it pass (disabling a cop, adding a Brakeman ignore,
`eslint-disable`, `@ts-ignore`, skipping a test) unless the person explicitly asks for it, and never merge a pull
request yourself.

| Check (GitHub) | Runs | Fails when | Run it locally before pushing |
| --- | --- | --- | --- |
| **Backend / Brakeman** | `bin/brakeman --no-pager --exit-on-warn` | Any security warning, including low confidence | `docker compose exec backend bin/brakeman --no-pager --exit-on-warn` |
| **Backend / RSpec** | `bundle exec rspec` against PostgreSQL | Any failing spec | `docker compose exec backend bundle exec rspec` |
| **Backend / RuboCop (changed files)** | RuboCop on the Ruby files the pull request changes | An offense in a file you touched | `docker compose exec backend bin/rubocop <files>` |
| **Web / Lint, typecheck, test & build** | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` | Any ESLint error, type error, failing test or broken production build | the same four commands in `web/` (inside the `web` container) |
| **Mobile / Lint, typecheck & test** | `yarn lint`, `yarn typecheck`, `yarn test --ci` | Any lint error, type error or failing test | the same commands in `kinko-mobile/` |

A change that touches money, payments, authentication or webhooks also needs specs that prove the rules in
sections 3 and 4 still hold (including concurrency where it applies).

## 6. How agents work here

Kinko handles money, so three gates have no exception, whatever the size or urgency of the change:

- **Nothing ships without tests.** New behaviour comes with tests that prove it; a bug fix comes with a test that
  fails without the fix.
- **No push without passing tests.** The checks in section 5 pass locally first, for every app the change affects. If
  it belongs to no single app (documentation, Docker, CI), run them all.
- **No merge without green CI.** Every check, on the latest commit. A red or pending check is never "unrelated".

If a check cannot run locally, do not push: say so and ask the person.

### The workflow, in order

1. **Issue.** Every piece of work starts from a GitHub issue that says why and what. Reuse an open one if it exists.
2. **Branch.** Create it from an up-to-date `main`: `feat/`, `fix/`, `perf/`, `docs/`, `ci/` or `chore/` plus a short
   description. One issue, one branch.
3. **Build and test.** Write the change and its tests together. Cover refusals, not only success: insufficient funds,
   wrong owner, repeated requests, concurrency.
4. **Check locally**, as described above.
5. **Commit and push**, only when the person asks. Stage files by name and leave out changes that are not yours.
   `backend/db/schema.rb` is regenerated from the local database: commit only the hunks your migration produced.
6. **Pull request.** Explain why, what changed and which checks ran, with their results. Put `Closes #<issue>` in the
   description so that merging it closes the issue.
7. **CI.** Follow it until every check is green. Fix the cause of a failure, never the check.
8. **Merge.** The person merges, not the agent.
9. **Clean up.** Return to `main` and delete the local branch once it is pushed. Delete the remote branch only after
   the merge: deleting it earlier closes the pull request. After the merge, update `main`.

### Working rules

1. Read this file, then the README of the app you are changing (`backend/README.md`, `web/README.md`,
   `kinko-mobile/README.md`) and any nested `AGENTS.md`. For the gateway, also read
   `backend/docs/payment-gateway.md`.
2. The stack runs in Docker: backend and web dependencies live inside the containers, so run their commands with
   `docker compose exec <service> …`, not on the host. The mobile app is not in the stack and runs on the host.
3. `web/` runs a Next.js version newer than most training data: read the docs bundled in
   `node_modules/next/dist/docs/` before using a Next.js API (see `web/AGENTS.md`).
4. Code, comments, commit messages, issues, pull requests and documentation are written in English.
5. Report results as they are: if a check fails or a step was skipped, say so.
6. When a requirement about money is ambiguous, ask. Do not guess.

## 7. Changing this file

Rules are added here only when they are permanent. Each new rule states what must or must not happen, and why if
it is not obvious. Removing or relaxing a rule is a decision for the repository owner, not for an agent.
