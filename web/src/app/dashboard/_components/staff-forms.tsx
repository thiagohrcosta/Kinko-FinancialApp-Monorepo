"use client";

import { useActionState } from "react";
import { keepFields } from "@/lib/keep-fields";
import type { FormState } from "@/lib/form-state";
import { useNotice } from "./notice";

export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

const idle: FormState = { status: "idle" };

/** The error next to the form. What went well is a notice, because the refresh may remove the form. */
function FormError({ state }: { state: FormState }) {
  if (state.status !== "error") return null;
  return (
    <p role="alert" className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
      {state.error}
    </p>
  );
}

function useNoticedAction(action: FormAction) {
  const notice = useNotice();
  return useActionState<FormState, FormData>(async (prev, formData) => {
    const next = await action(prev, formData);
    if (next.status === "done") notice(next.message);
    return next;
  }, idle);
}

type ActionFormProps = {
  action: FormAction;
  button: string;
  /** Says what the button is about, where several look the same. */
  label?: string;
  /** Asked before sending. A function reads the form, and answers null to ask nothing. */
  question?: string | ((formData: FormData) => string | null);
  tone?: "primary" | "outline";
  className?: string;
  children?: React.ReactNode;
};

/** Any staff or loan form: keeps what was typed, asks before sending, says what happened. */
export function ActionForm({ action, button, label, question, tone = "primary", className = "space-y-3", children }: ActionFormProps) {
  const [state, formAction, pending] = useNoticedAction(action);
  return (
    <form onSubmit={keepFields(formAction, typeof question === "function" ? question : () => question ?? null)} className={className}>
      {children}
      <button type="submit" disabled={pending} aria-label={label} className={tone === "primary" ? "btn-kinko h-11! rounded-xl! text-sm!" : "btn-outline disabled:opacity-60"}>
        {pending ? "Saving…" : button}
      </button>
      <FormError state={state} />
    </form>
  );
}

type DecisionFormProps = {
  action: FormAction;
  id: string;
  /** What is being decided: "the loan of $5,000.00 to Ana". */
  subject: string;
  approve?: string;
  decline?: string;
  warning?: string;
  reasonLabel: string;
  children?: React.ReactNode;
};

/** Approve or decline in one form; declining needs the reason. */
export function DecisionForm({ action, id, subject, approve = "Approve", decline = "Decline", warning = "", reasonLabel, children }: DecisionFormProps) {
  const [state, formAction, pending] = useNoticedAction(action);
  const question = (data: FormData) => (data.get("decision") === "decline" ? `${decline} ${subject}?` : `${approve} ${subject}?${warning}`);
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
        <button type="submit" name="decision" value="approve" disabled={pending} aria-label={`${approve} ${subject}`} className="btn-kinko h-11! rounded-xl! text-sm!">
          {approve}
        </button>
        <button type="submit" name="decision" value="decline" disabled={pending} aria-label={`${decline} ${subject}`} className="btn-outline disabled:opacity-60">
          {decline}
        </button>
      </div>
      <FormError state={state} />
    </form>
  );
}

export function ReasonField({ id, label = "Reason", placeholder }: { id: string; label?: string; placeholder?: string }) {
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <textarea id={id} name="reason" rows={2} maxLength={500} required placeholder={placeholder} className="field" />
    </div>
  );
}
