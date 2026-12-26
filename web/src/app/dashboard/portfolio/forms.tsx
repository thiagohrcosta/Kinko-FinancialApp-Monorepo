"use client";

import { useState } from "react";
import { money } from "@/lib/credit-text";
import type { LoanTerms } from "@/lib/loans";
import { LoanFields } from "../_components/loan-fields";
import { ActionForm, DecisionForm, ReasonField } from "../_components/staff-forms";
import { addInteractionAction, changeLimitsAction, completeFollowUpAction, decideCreditAction, decideLoanAction, offerLoanAction, requestBlockAction } from "./actions";

function LimitSelects({ id, options, card, overdraft }: { id: string; options: number[]; card: number; overdraft: number }) {
  const fields = [
    { name: "card_limit_cents", label: "Card limit", value: card },
    { name: "overdraft_limit_cents", label: "Overdraft limit", value: overdraft },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => (
        <div key={f.name}>
          <label htmlFor={`${id}-${f.name}`} className="field-label">
            {f.label}
          </label>
          <select id={`${id}-${f.name}`} name={f.name} defaultValue={f.value} className="field">
            {options.map((cents) => (
              <option key={cents} value={cents}>
                {cents === 0 ? "None" : money(cents)}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}

const REASON = "Reason (required to decline: the client sees it)";

type CreditDecisionProps = { clientId: number; name: string; options: number[]; card: number; overdraft: number };

export function CreditDecisionForm({ clientId, name, options, card, overdraft }: CreditDecisionProps) {
  return (
    <DecisionForm action={decideCreditAction.bind(null, clientId)} id="credit" subject={`the card and overdraft of ${name}`} reasonLabel={REASON}>
      <LimitSelects id="credit" options={options} card={card} overdraft={overdraft} />
    </DecisionForm>
  );
}

export function LoanDecisionForm({ loanId, name, principal }: { loanId: string; name: string; principal: number }) {
  return <DecisionForm action={decideLoanAction.bind(null, loanId)} id={`loan-${loanId}`} subject={`the loan of ${money(principal)} to ${name}`} reasonLabel={REASON} />;
}

export function ChangeLimitsForm({ clientId, options, card, overdraft }: { clientId: number; options: number[]; card: number; overdraft: number }) {
  return (
    <ActionForm action={changeLimitsAction.bind(null, clientId)} button="Change limits" question="Change this client's limits?" tone="outline">
      <LimitSelects id="limits" options={options} card={card} overdraft={overdraft} />
      <ReasonField id="limits-reason" />
    </ActionForm>
  );
}

export function OfferLoanForm({ clientId, terms }: { clientId: number; terms: LoanTerms }) {
  return (
    <ActionForm action={offerLoanAction.bind(null, clientId)} button="Send offer" question="Send this offer to the client?">
      <LoanFields terms={terms} />
    </ActionForm>
  );
}

const KINDS = { call: "Call", email: "Email", meeting: "Meeting", collection: "Collection", note: "Internal note" };

export function InteractionForm({ clientId, overdue }: { clientId: number; overdue: boolean }) {
  const [kind, setKind] = useState<string>(overdue ? "collection" : "call");
  return (
    <ActionForm action={addInteractionAction.bind(null, clientId)} button="Save" tone="outline">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-kind" className="field-label">
            Type
          </label>
          <select id="contact-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="field">
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="contact-follow-up" className="field-label">
            {kind === "collection" ? "Will pay on" : "Follow up on"} <span className="font-normal text-[#6b6b6b]">(optional)</span>
          </label>
          <input id="contact-follow-up" name="follow_up_on" type="date" className="field" />
        </div>
      </div>
      {kind === "collection" && (
        <div>
          <label htmlFor="contact-promised" className="field-label">
            Amount promised <span className="font-normal text-[#6b6b6b]">(optional)</span>
          </label>
          <input id="contact-promised" name="promised" inputMode="decimal" placeholder="300.00" className="field" />
        </div>
      )}
      <div>
        <label htmlFor="contact-body" className="field-label">
          What happened
        </label>
        <textarea id="contact-body" name="body" rows={2} required maxLength={2000} className="field" />
      </div>
    </ActionForm>
  );
}

export function CompleteFollowUp({ id, name }: { id: number; name: string }) {
  return <ActionForm action={completeFollowUpAction.bind(null, id)} button="Done" label={`Follow-up with ${name} done`} tone="outline" className="shrink-0" />;
}

export function RequestBlockForm({ clientId }: { clientId: number }) {
  return (
    <ActionForm action={requestBlockAction.bind(null, clientId)} button="Request login block" tone="outline" question="Ask a general manager to block this login?">
      <ReasonField id="block-reason" placeholder="What makes this login unsafe?" />
    </ActionForm>
  );
}
