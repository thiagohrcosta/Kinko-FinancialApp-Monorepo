# Kinko's staff: general managers and account managers

Two profiles work inside the bank, each with their own area in the web app and their own API:

- The **general manager** answers for the whole bank: money, credit risk, people and who can log in.
- The **account manager** answers for a portfolio of clients: sells credit, decides it up to a limit, and collects.

`admin`, the older technical role, keeps the credit back office (`/dashboard/admin`) and does not see these areas.

## Who can do what

| | Customer | Account manager | General manager | Admin |
| --- | :-: | :-: | :-: | :-: |
| Own bank account, card and loans (web and mobile) | yes | yes | yes | yes |
| Bank overview: cash, deposits, revenue, risk, growth | – | – | yes | – |
| Contracts closed by each manager | – | own | all | – |
| Clients' details, score and contact history | – | own portfolio | all | score, in credit requests |
| Approve or decline a card and overdraft | – | own portfolio, up to $10,000 | any amount | yes |
| Change a client's limits | – | own portfolio, up to $10,000 | any amount | yes |
| Offer a loan or financing | – | own portfolio; above $10,000 it becomes a proposal | – (decides, does not propose) | – |
| Approve or decline a client's loan request | – | own portfolio, up to $10,000 | any amount | – |
| Log contacts, promises to pay and follow-ups | – | own portfolio | all | – |
| Collections queue | – | own portfolio | all | – |
| **Request** a login block | – | own portfolio | blocks directly | – |
| **Block and unblock** a login | – | – | customers and account managers | – |
| Hire and dismiss account managers, assign clients | – | – | yes | – |
| See what every employee saw and changed | – | – | yes | – |

Rules that hold for everyone:

- The role is read from the database on every request, never from the token. Without the role, the API answers the same
  `404` as an unknown address, and so does a client from someone else's portfolio.
- Nobody decides their own credit, whatever the role.
- A client without a manager, or an employee asking for credit, goes to a general manager.
- Opening a client and every decision are recorded, with who, when and why (**Access & activity**).

## The screens

### General manager

| Screen | What it is for |
| --- | --- |
| Bank overview | Cash, deposits, Kinko's own account, credit, overdue money, employees, contracts per manager, 12 months of history, and *What needs you* |
| Approvals | Loans and cards above an account manager's authority, and login block requests |
| Team | Account managers and what each closed; add or dismiss one |
| Clients | Every client; select some and assign them to a manager |
| Collections | Everyone who is late, the oldest debt first |
| Access & activity | Blocked logins, and the record of what employees did |

![Bank overview](screenshots/staff/general-manager-overview.png)
![Approvals](screenshots/staff/general-manager-approvals.png)
![Team](screenshots/staff/general-manager-team.png)

### Account manager

| Screen | What it is for |
| --- | --- |
| My portfolio | Requests to decide, follow-ups for today, who to offer credit to, and what they closed |
| My clients | Search and filters: overdue, without a card, login blocked |
| Client | One client in one page: money, score, requests, limits, loans, contacts, login |
| Collections | Their clients who are late, with the last contact and what was promised |

![My portfolio](screenshots/staff/account-manager-portfolio.png)
![Client](screenshots/staff/account-manager-client.png)
![Collections](screenshots/staff/account-manager-collections.png)

## Blocking a login

This blocks the **login, not the bank account**. The balance stays, money still arrives and automatic debits still run.
(A bank account blocked by overdue debt is something else, and is lifted by paying.)

1. An account manager asks for the block, with a reason. One request per client can wait at a time.
2. A general manager approves or rejects it, or blocks directly.
3. Every open session ends at once, API keys of that user stop working, and the login answers `403 access_blocked`.
   The person is told to contact support, never the reason, and only after typing the right password.
4. Only a general manager unblocks. Old sessions stay dead: the person logs in again.

General managers, admins and Kinko's internal user can't be blocked here, and nobody can block themself.

## Lending

| | Personal loan | Financing |
| --- | --- | --- |
| Interest | 1% a month, like the overdraft | 1% a month |
| Term | 1 to 24 months | 6 to 60 months |
| Amount | $100 to $20,000 | $1,000 to $100,000, for one purchase |

- **Flow:** the client asks or the manager offers → the manager decides within their authority, or a general manager
  decides → the client sees every installment and the total → only when they accept is the money paid out.
- **Authority:** $10,000 per client, counting *everything*: card and overdraft (the limit, or the debt when it is
  larger) + what is owed on loans + open offers. A large credit can't be split into small ones, and lowering a limit
  below a debt doesn't make room for more. Lowering a limit never needs authority.
- An offer is valid for 7 days, and a client has one open request or offer at a time.
- **Late:** 2% of the installment once, plus 1% a month over its principal, charged by the day.
- Installments come from the client's own money, never from the overdraft. Automatic debit is the client's choice.
- **What the client confirms is what is paid.** Paying sends the amount on the screen (`expected_cents`); if it is no
  longer that, the answer is `409 loan_amount_changed` and nothing moves.
- **The money pays debts first:** an overdraft in use and overdue invoices are paid from the loan. The client sees how
  much (`settles_first_cents`) before accepting.
- **Paying early** removes the interest of the months that have not started.
- Every loan has its own ledger account: what is owed is its balance, never a stored number.

The terms live in `backend/app/domain/credit/loan_terms.rb` and the authority in `credit/authority.rb`.

## What each number means

| Number | Definition |
| --- | --- |
| Client deposits | Sum of the positive balances of the clients' accounts, employees included |
| Kinko's own account | Balance of the revenue account: interest, fees and late charges earned |
| Credit outstanding | Loans + card balances + overdrafts in use |
| Cash held | Deposits + own money − credit outstanding |
| Ledger check | Every entry added up. Anything but zero is an accounting error |
| Contract | A loan the client accepted, or a card approved, in the period. It counts for the manager who proposed it, also when a general manager had the last word |
| Lent / limits granted | Principal of those loans / card plus overdraft limits of those approvals |
| Overdue | Late loan installments and card invoices, and overdrafts used for more than the 15 free days |
| Contacts | Calls, emails, meetings and collections logged. Internal notes don't count |

*What needs you* appears when: the ledger is not zero; there is debt over 90 days late; 5% or more of the credit is overdue;
decisions are waiting; a manager closed nothing in the period; the ten largest clients hold half of the deposits; credit is
above 90% or below 30% of the deposits; or clients have no manager. These limits are Kinko's own starting points, not
regulation (`web/src/lib/staff-text.ts`).

## API

All under `/api/v1`, with the user's session token. API keys are refused.

| Path | Who |
| --- | --- |
| `GET portfolio/overview`, `portfolio/collections`, `portfolio/clients`, `portfolio/clients/:id` | both |
| `PATCH portfolio/clients/:id/limits` | both |
| `POST portfolio/clients/:id/application/approval`, `…/application/decline`, `…/interactions` | both |
| `POST portfolio/clients/:id/loans`, `…/access_block_requests` | account manager |
| `POST portfolio/loans/:id/approval`, `…/decline`, `portfolio/interactions/:id/completion` | both |
| `GET management/overview`, `management/approvals`, `management/activity` | general manager |
| `GET`, `POST`, `DELETE management/staff`; `POST management/assignments` | general manager |
| `GET`, `POST`, `DELETE management/access_blocks`; `POST management/access_block_requests/:id/approval`, `…/rejection` | general manager |
| `GET`, `POST loans`; `GET`, `PATCH loans/:id`; `POST loans/:id/acceptance`, `…/refusal`, `…/payoff`, `…/installments/:number/payment` | the client |

## Setting it up

```bash
bin/rails db:migrate
bin/rails "staff:promote[person@example.com,general_manager]"   # the only way to make a general manager
bin/rails "staff:demote[person@example.com]"
```

The person must already have a Kinko user. General managers add account managers in the **Team** screen.

In development, `bin/rails db:seed` creates a bank with a year of history: `general.manager@kinko.com`,
`ana.manager@kinko.com`, `bruno.manager@kinko.com` and `carla.manager@kinko.com`, password `password123`. They are never
created in production.

## Why these tools

There is no official list of what each role does; job descriptions and KPI guides agree on this much:

| What the market says | What it became here |
| --- | --- |
| A bank's management follows deposits, loan-to-deposit, efficiency and growth ([NetSuite](https://www.netsuite.com/portal/resource/articles/financial-management/banking-kpis.shtml), [ClearPoint](https://www.clearpointstrategy.com/blog/bank-kpis), [FIS](https://www.fisglobal.com/insights/10-metrics-and-kpis-every-financial-institution-should-track)) | Bank overview |
| Late credit is read by age. Nubank, for one, reports 15–90 days and 90+ separately ([Q4 2025 results](https://international.nubank.com.br/company/nu-holdings-ltd-reports-fourth-quarter-and-full-year-2025-financial-results/)) | Overdue by age |
| Branch managers lead the team and answer for its targets ([Quero Bolsa](https://querobolsa.com.br/carreiras-e-profissoes/gerente-de-banco), [CBO 1417](https://www.salario.com.br/ocupacao/cargos/cbo-141710-cargos/), [VisBanking](https://visbanking.com/bank-branch-performance-metrics)) | Contracts per manager, Team |
| Relationship managers keep a portfolio, cross-sell and propose credit ([JobDescription.org](https://jobdescription.org/jobs/finance/relationship-manager), [Indeed](https://br.indeed.com/recrutamento/descrição-da-vaga/gerente-de-contas)) | My portfolio, *Who to offer credit to*, offers |
| Sensitive actions take two people ([maker-checker](https://en.wikipedia.org/wiki/Maker-checker)) | Authority, approvals, block requests |

Most of these are vendor guides and job pages, not standards.

## Not included

- Targets and commission per manager, cost and efficiency ratios: Kinko does not record goals or expenses.
- Renegotiating a debt into a new loan; managers record promises to pay.
- The overview reads the ledger every time it opens. With a very large ledger it will need summaries per day.
