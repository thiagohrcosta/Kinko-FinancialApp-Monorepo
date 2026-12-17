# AGENTS.md — the law of this repository

Every agent (Claude Code, Codex, Cursor, Copilot, or any other) reads this file before starting work in this
repository. It records what Kinko is and the rules that do not change. When a task conflicts with a rule here,
the rule wins: stop and ask the person instead of working around it.

Claude Code loads this file through `CLAUDE.md` (which imports it). Keep all shared rules **here**, not in
`CLAUDE.md`, so every agent reads the same law.

This file only holds what is permanent. Anything with an expiry date (current tasks, versions in flight, TODOs,
known bugs, metrics) belongs in issues, pull requests or `docs/`, never here.

---

## 1. What Kinko is

Kinko is a **ledger-first digital bank and payment gateway**.

- Users deposit with a card (Stripe), transfer to each other, pay businesses with a payment code, a QR code or a
  hosted checkout, and see a statement.
- Businesses create charges, receive signed webhooks, manage API keys and refund payments, the same way they would
  integrate any payment gateway.
- Stripe is only the external card processor. **Kinko keeps its own accounting**: every movement of money lives in
  Kinko's double-entry ledger.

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

## 4. Immutable security rules

1. Secrets are never committed (`.env`, keys, credentials). Use environment variables and the `.env.example` files.
2. API keys are shown once and stored only as digests. API keys cannot manage other keys or webhooks.
3. Webhook URLs must resolve to public addresses (SSRF protection).
4. The web app is a **BFF**: the browser never calls Rails directly with a token. The JWT lives in an `httpOnly`
   cookie and server code (`web/src/lib/api.ts`) attaches it. Never expose the token to client components.
5. Redirect targets are validated (`safeInternalPath`, `safeExternalUrl`); never redirect to a raw user-supplied URL.
6. Errors returned by the API keep the machine-readable shape `{ "error": { "type", "code", "message", "param" } }`.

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

1. Read this file, then the README of the app you are changing (`backend/README.md`, `web/README.md`,
   `kinko-mobile/README.md`) and any nested `AGENTS.md`.
2. The stack runs in Docker: dependencies live inside the containers, so run commands with
   `docker compose exec <service> …`, not on the host.
3. `web/` runs a Next.js version newer than most training data: read the docs bundled in
   `node_modules/next/dist/docs/` before using a Next.js API (see `web/AGENTS.md`).
4. Work on a branch and open a pull request; `main` accepts nothing else. Commit and push only when the person asks.
5. Code, comments, commit messages and documentation are written in English.
6. Report results as they are: if a check fails or a step was skipped, say so.

## 7. Changing this file

Rules are added here only when they are permanent. Each new rule states what must or must not happen, and why if
it is not obvious. Removing or relaxing a rule is a decision for the repository owner, not for an agent.
