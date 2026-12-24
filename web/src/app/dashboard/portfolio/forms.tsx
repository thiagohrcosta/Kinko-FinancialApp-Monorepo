"use client";

import { useActionState, useState } from "react";
import { money, percent } from "@/lib/credit-text";
import type { FormState } from "@/lib/form-state";
import { keepFields } from "@/lib/keep-fields";
import type { LoanTerms } from "@/lib/loans";
import { LOAN_KINDS } from "@/lib/staff-text";
import { ActionForm, Feedback, ReasonField, type FormAction } from "../_components/staff-forms";
import { addInteractionAction, changeLimitsAction, completeFollowUpAction, decideCreditAction, decideLoanAction, offerLoanAction, requestBlockAction } from "./actions";

const idle: FormState = { status: "idle" };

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

/** Approve or decline in one form; declining needs the reason. */
function Decision({ action, id, children, reasonLabel }: { action: FormAction; id: string; children?: React.ReactNode; reasonLabel: string }) {
  const [state, formAction, pending] = useActionState(action, idle);
  const question = (data: FormData) => (data.get("decision") === "decline" ? "Decline it?" : "Approve it?");
  return (
    <form onSubmit={keepFields(formAction, question)} className="space-y-3">
      {children}
      <div>
        <label htmlFor={`${id}-reason`} className="field-label">
          {reasonLabel}
        </label>
        <textarea id={`${id}-reason`} name="reason" rows={2} maxLength={500} className="field" />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="approve" disabled={pending} className="btn-kinko h-11! rounded-xl! text-sm!">
          Approve
        </button>
        <button type="submit" name="decision" value="decline" disabled={pending} className="btn-outline disabled:opacity-60">
          Decline
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function CreditDecisionForm({ clientId, options, card, overdraft }: { clientId: number; options: number[]; card: number; overdraft: number }) {
  return (
    <Decision action={decideCreditAction.bind(null, clientId)} id="credit" reasonLabel="Reason (required to decline: the client sees it)">
      <LimitSelects id="credit" options={options} card={card} overdraft={overdraft} />
    </Decision>
  );
}

export function LoanDecisionForm({ loanId }: { loanId: string }) {
  return <Decision action={decideLoanAction.bind(null, loanId)} id={`loan-${loanId}`} reasonLabel="Reason (required to decline: the client sees it)" />;
}

export function ChangeLimitsForm({ clientId, options, card, overdraft }: { clientId: number; options: number[]; card: number; overdraft: number }) {
  return (
    <ActionForm action={changeLimitsAction.bind(null, clientId)} button="Change limits" question="Change this client's limits?" tone="outline">
      <LimitSelects id="limits" options={options} card={card} overdraft={overdraft} />
      <ReasonField id="limits-reason" />
    </ActionForm>
  );
}

export function LoanFields({ terms }: { terms: LoanTerms }) {
  const [kind, setKind] = useState(terms.products[0].kind);
  const product = terms.products.find((p) => p.kind === kind) ?? terms.products[0];
  return (
    <>
      <div>
        <label htmlFor="loan-kind" className="field-label">
          Product
        </label>
        <select id="loan-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="field">
          {terms.products.map((p) => (
            <option key={p.kind} value={p.kind}>
              {LOAN_KINDS[p.kind]} · {percent(p.monthly_rate_bps)} a month
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="loan-amount" className="field-label">
            Amount ({money(product.min_cents)} to {money(product.max_cents)})
          </label>
          <input id="loan-amount" name="amount" inputMode="decimal" required placeholder="2,500.00" className="field" />
        </div>
        <div>
          <label htmlFor="loan-months" className="field-label">
            Months ({product.min_months} to {product.max_months})
          </label>
          <input id="loan-months" name="months" type="number" required min={product.min_months} max={product.max_months} defaultValue={12} className="field" />
        </div>
      </div>
      <div>
        <label htmlFor="loan-purpose" className="field-label">
          {kind === "financing" ? "What it pays for" : "Purpose"}
        </label>
        <input id="loan-purpose" name="purpose" required maxLength={140} className="field" />
      </div>
    </>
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

export function CompleteFollowUp({ id }: { id: number }) {
  return <ActionForm action={completeFollowUpAction.bind(null, id)} button="Done" tone="outline" className="shrink-0" />;
}

export function RequestBlockForm({ clientId }: { clientId: number }) {
  return (
    <ActionForm action={requestBlockAction.bind(null, clientId)} button="Request login block" tone="outline" question="Ask a general manager to block this login?">
      <ReasonField id="block-reason" placeholder="What makes this login unsafe?" />
    </ActionForm>
  );
}
