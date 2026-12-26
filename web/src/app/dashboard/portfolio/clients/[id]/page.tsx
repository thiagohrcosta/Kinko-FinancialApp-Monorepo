import type { Metadata } from "next";
import { Suspense } from "react";
import { day, money, ordinal, percent } from "@/lib/credit-text";
import { getClient, type ClientProfile, type StaffLoan } from "@/lib/staff";
import { LOAN_KINDS, LOAN_STATUSES, dollars, plural } from "@/lib/staff-text";
import { CardSkeleton } from "../../../_components/skeleton";
import { Badge, Empty, Facts, PageTitle, Panel, Tile } from "../../../_components/staff-ui";
import { notFoundForOthers } from "../../../admin/_components";
import { BlockAccessForm, UnblockAccessForm } from "../../../management/forms";
import { ChangeLimitsForm, CompleteFollowUp, CreditDecisionForm, InteractionForm, LoanDecisionForm, OfferLoanForm, RequestBlockForm } from "../../forms";

export const metadata: Metadata = { title: "Client · Kinko" };

function Money({ profile }: { profile: ClientProfile }) {
  const { account, card, exposure, overdue } = profile;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile label="Balance" value={money(account.balance_cents)} alert={account.balance_cents < 0} note={account.status === "blocked" ? "Bank account blocked by debt" : undefined} />
      <Tile label="Card" value={card ? money(card.debt_cents) : "None"} note={card ? `of ${dollars(card.limit_cents)}${card.status === "blocked" ? " · blocked" : ""}` : "No Kinko card yet"} />
      <Tile label="Total credit granted" value={dollars(exposure.total_cents)} note={`Card, overdraft and loans. Account managers decide up to ${dollars(exposure.authority_cents)}`} />
      <Tile label="Overdue" value={money(overdue?.overdue_cents ?? 0)} alert={Boolean(overdue)} note={overdue ? `${plural(overdue.days_late, "day")} late` : "Up to date"} />
    </div>
  );
}

function Application({ profile }: { profile: ClientProfile }) {
  const { application, client, can, score, allowed_limits_cents: options } = profile;
  if (!application) return null;
  const proposal = application.escalation;
  return (
    <Panel title="Card and overdraft request" note={`Asked on ${day(application.created_at)}, invoice due on the ${ordinal(application.due_day)}.`}>
      {proposal && (
        <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {proposal.by} proposed a card of {money(proposal.card_limit_cents)} and an overdraft of {money(proposal.overdraft_limit_cents)}
          {proposal.reason && <>: “{proposal.reason}”</>}. A general manager decides.
        </p>
      )}
      {can.decide_application && (
        <CreditDecisionForm
          clientId={client.id}
          name={client.name}
          options={options}
          card={proposal?.card_limit_cents ?? score.suggested_limit_cents}
          overdraft={proposal?.overdraft_limit_cents ?? 0}
        />
      )}
    </Panel>
  );
}

function LoanItem({ loan, canDecide }: { loan: StaffLoan; canDecide: boolean }) {
  const status = LOAN_STATUSES[loan.status];
  return (
    <li className="py-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">
            {LOAN_KINDS[loan.kind]} · {loan.purpose}
          </p>
          <p className="text-xs text-[#6b6b6b]">
            {money(loan.principal_cents)} in {loan.months} x {money(loan.installment_cents)}, {percent(loan.monthly_rate_bps)} a month
            {loan.manager && ` · ${loan.manager}`}
          </p>
          {loan.status === "active" && (
            <p className="text-xs text-[#6b6b6b]">
              {loan.installments_paid} of {loan.months} paid · {money(loan.outstanding_cents)} left
              {loan.next_due_on && ` · next ${day(loan.next_due_on)}`}
            </p>
          )}
          {loan.overdue_cents > 0 && <p className="text-xs font-semibold text-kinko">{money(loan.overdue_cents)} overdue</p>}
          {loan.decision_reason && <p className="text-xs text-[#6b6b6b]">“{loan.decision_reason}”</p>}
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      {canDecide && (
        <div className="mt-3">
          <LoanDecisionForm loanId={loan.id} name={loan.client.name} principal={loan.principal_cents} />
        </div>
      )}
    </li>
  );
}

function Loans({ profile }: { profile: ClientProfile }) {
  const general = profile.can.block_access || profile.can.unblock_access;
  const decidable = (loan: StaffLoan) => loan.status === "requested" || (general && loan.status === "pending_approval");
  return (
    <Panel title="Loans and financing">
      {profile.loans.length === 0 ? (
        <Empty>No loans yet.</Empty>
      ) : (
        <ul className="divide-y divide-black/5">
          {profile.loans.map((loan) => (
            <LoanItem key={loan.id} loan={loan} canDecide={decidable(loan)} />
          ))}
        </ul>
      )}
      {profile.can.offer_loan && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-kinko-link">Offer a loan</summary>
          <div className="mt-3">
            <OfferLoanForm clientId={profile.client.id} terms={profile.loan_terms} />
          </div>
        </details>
      )}
    </Panel>
  );
}

const CONTACTS = { note: "Internal note", call: "Call", email: "Email", meeting: "Meeting", collection: "Collection" };

function History({ profile }: { profile: ClientProfile }) {
  return (
    <Panel title="Contact history">
      <InteractionForm key={profile.interactions[0]?.id} clientId={profile.client.id} overdue={Boolean(profile.overdue)} />
      {profile.interactions.length === 0 && (
        <div className="mt-4">
          <Empty>No contact recorded yet.</Empty>
        </div>
      )}
      <ul className="mt-4 divide-y divide-black/5 text-sm">
        {profile.interactions.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="text-xs text-[#6b6b6b]">
                {CONTACTS[i.kind]} · {day(i.created_at)} · {i.author}
              </p>
              <p className="break-words whitespace-pre-line">{i.body}</p>
              {i.follow_up_on && (
                <p className="text-xs font-medium">
                  {i.promised_cents !== null ? `Promised ${money(i.promised_cents)} on` : "Follow up on"} {day(i.follow_up_on)}
                  {i.follow_up_done_at && " · done"}
                </p>
              )}
            </div>
            {i.follow_up_on && !i.follow_up_done_at && <CompleteFollowUp id={i.id} name={profile.client.name} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

const REQUEST_TONES = { pending: "warning", approved: "bad", rejected: "neutral" } as const;

function Access({ profile }: { profile: ClientProfile }) {
  const { access, can, client } = profile;
  return (
    <Panel title="Login access" note="Only the login: the bank account keeps its balance and still receives money.">
      <p className="text-sm">
        {access.blocked ? <Badge tone="bad">Blocked</Badge> : <Badge tone="good">Active</Badge>}
        {access.blocked && (
          <span className="ml-2">
            since {day(access.blocked_at!)}: “{access.reason}”
          </span>
        )}
      </p>
      <ul className="mt-2 space-y-1 text-xs text-[#6b6b6b]">
        {access.requests.map((r) => (
          <li key={r.id}>
            <Badge tone={REQUEST_TONES[r.status]}>{r.status}</Badge> {r.requested_by} asked for a block on {day(r.created_at)}: “{r.reason}”
            {r.decision_reason && <> — {r.decided_by}: “{r.decision_reason}”</>}
          </li>
        ))}
      </ul>
      <div className="mt-3">
        {can.block_access && <BlockAccessForm userId={client.id} />}
        {can.unblock_access && <UnblockAccessForm userId={client.id} />}
        {can.request_access_block && <RequestBlockForm clientId={client.id} />}
      </div>
    </Panel>
  );
}

async function Client({ params }: { params: PageProps<"/dashboard/portfolio/clients/[id]">["params"] }) {
  const profile = await getClient((await params).id).catch(notFoundForOthers);
  const { client, score, card, account, can } = profile;

  return (
    <div className="space-y-5">
      <PageTitle title={client.name}>
        {client.user_type === "business" ? `Business · ${client.business_sector}` : "Individual"} · client since {day(client.client_since)} ·{" "}
        {client.manager ? `managed by ${client.manager.name}` : "no account manager"}
      </PageTitle>
      <Money profile={profile} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Application profile={profile} />
          <Loans profile={profile} />
          {can.change_limits && card && (
            <Panel title="Limits">
              <ChangeLimitsForm
                key={`${card.limit_cents}-${account.overdraft_limit_cents}`}
                clientId={client.id}
                options={profile.allowed_limits_cents}
                card={card.limit_cents}
                overdraft={account.overdraft_limit_cents}
              />
            </Panel>
          )}
          <Panel title="Credit score, last 24 months">
            <p className="text-3xl font-bold">
              {score.score}
              <span className="text-base font-medium text-[#6b6b6b]"> / 100</span>
            </p>
            {score.flags.insufficient_history && <p className="mt-1 text-sm text-amber-800">Less than 6 months of history: it says little about this client.</p>}
            <Facts
              rows={[
                ["Average monthly income", money(score.inputs.average_monthly_income_cents)],
                ["Average balance", money(score.inputs.average_balance_cents)],
                ["Months with income", score.inputs.months_with_income],
                ["Suggested limit", money(score.suggested_limit_cents)],
              ]}
            />
          </Panel>
        </div>
        <div className="space-y-5">
          <History profile={profile} />
          <Panel title="Contact">
            <Facts
              rows={[
                ["Name", client.full_name],
                ["Email", client.email],
                ["Phone", client.phone],
                ["City", [client.city, client.state].filter(Boolean).join(", ")],
              ]}
            />
          </Panel>
          <Access profile={profile} />
        </div>
      </div>
    </div>
  );
}

export default function ClientPage({ params }: PageProps<"/dashboard/portfolio/clients/[id]">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <Client params={params} />
    </Suspense>
  );
}
