"use client";

import { useActionState } from "react";
import { money } from "@/lib/credit-text";
import { keepFields } from "@/lib/keep-fields";
import { changeLimitsAction, decideApplicationAction, type AdminState } from "./actions";

const initialState: AdminState = { status: "idle" };

function LimitSelect({ id, name, label, options, defaultValue }: { id: string; name: string; label: string; options: number[]; defaultValue: number }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <select id={id} name={name} defaultValue={defaultValue} className="field">
        {options.map((cents) => (
          <option key={cents} value={cents}>
            {cents === 0 ? "None" : money(cents)}
          </option>
        ))}
      </select>
    </div>
  );
}

function Feedback({ state }: { state: AdminState }) {
  if (state.status === "idle") return null;
  const error = state.status === "error";
  return (
    <p role={error ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm ${error ? "bg-[#FFF5F5] text-kinko" : "bg-credit/12 text-credit"}`}>
      {error ? state.error : state.message}
    </p>
  );
}

export function DecisionForm({ id, options, suggested }: { id: string; options: number[]; suggested: number }) {
  const [state, formAction, pending] = useActionState(decideApplicationAction.bind(null, id), initialState);
  return (
    <form onSubmit={keepFields(formAction, (data) => (data.get("decision") === "approve" ? limitsQuestion(data) : "Decline this request?"))} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <LimitSelect id="card_limit" name="card_limit_cents" label="Card limit" options={options} defaultValue={suggested} />
        <LimitSelect id="overdraft_limit" name="overdraft_limit_cents" label="Overdraft limit" options={options} defaultValue={0} />
      </div>
      <div>
        <label htmlFor="reason" className="field-label">
          Reason <span className="font-normal text-subtle">(required to decline; the customer sees it)</span>
        </label>
        <textarea id="reason" name="reason" rows={2} maxLength={500} className="field resize-none" />
      </div>
      <Feedback state={state} />
      <div className="grid grid-cols-2 gap-3">
        <button type="submit" name="decision" value="decline" disabled={pending} className="btn-outline h-[50px]">
          Decline
        </button>
        <button type="submit" name="decision" value="approve" disabled={pending} className="btn-kinko">
          Approve
        </button>
      </div>
    </form>
  );
}

/** Shows exactly what will be applied before a decision that gives someone credit. */
function limitsQuestion(formData: FormData) {
  const limit = (name: string) => money(Number(formData.get(name)));
  return `Card limit: ${limit("card_limit_cents")}\nOverdraft limit: ${limit("overdraft_limit_cents")}\n\nApply these limits?`;
}

type LimitsFormProps = { cardId: string; options: number[]; cardLimit: number; overdraftLimit: number };

export function LimitsForm({ cardId, options, cardLimit, overdraftLimit }: LimitsFormProps) {
  const [state, formAction, pending] = useActionState(changeLimitsAction.bind(null, cardId), initialState);
  return (
    <form onSubmit={keepFields(formAction, limitsQuestion)} className="mt-3 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <LimitSelect id={`card-${cardId}`} name="card_limit_cents" label="Card limit" options={options} defaultValue={cardLimit} />
        <LimitSelect id={`overdraft-${cardId}`} name="overdraft_limit_cents" label="Overdraft limit" options={options} defaultValue={overdraftLimit} />
      </div>
      <label className="sr-only" htmlFor={`reason-${cardId}`}>
        Reason
      </label>
      <input id={`reason-${cardId}`} name="reason" required maxLength={500} placeholder="Reason for the change" className="field" />
      <Feedback state={state} />
      <button type="submit" disabled={pending} className="btn-outline">
        {pending ? "Saving…" : "Change limits"}
      </button>
    </form>
  );
}
