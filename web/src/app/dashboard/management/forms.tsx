"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form-state";
import { keepFields } from "@/lib/keep-fields";
import { ActionForm, Feedback, ReasonField } from "../_components/staff-forms";
import { assignAction, blockAction, decideBlockAction, dismissAction, hireAction, unblockAction } from "./actions";

export function HireForm() {
  return (
    <ActionForm action={hireAction} button="Make account manager" question="Give this person access to clients' data?">
      <div>
        <label htmlFor="hire-email" className="field-label">
          Email of their Kinko account
        </label>
        <input id="hire-email" name="email" type="email" required className="field" />
      </div>
    </ActionForm>
  );
}

export function DismissForm({ id, name, clients }: { id: number; name: string; clients: number }) {
  const question = `Remove ${name} as account manager?${clients > 0 ? ` ${clients} clients will be left without one.` : ""}`;
  return <ActionForm action={dismissAction.bind(null, id)} button="Dismiss" tone="outline" question={question} className="space-y-2" />;
}

/** Wraps the client table: its checkboxes are this form's fields. */
export function AssignForm({ managers, children }: { managers: { id: number; name: string }[]; children: React.ReactNode }) {
  return (
    <ActionForm action={assignAction} button="Assign selected">
      {children}
      <div className="max-w-xs border-t border-black/5 pt-3">
        <label htmlFor="assign-manager" className="field-label">
          Account manager for the selected clients
        </label>
        <select id="assign-manager" name="manager_id" defaultValue="" className="field">
          <option value="" disabled>
            Choose…
          </option>
          {managers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
          <option value="none">No manager</option>
        </select>
      </div>
    </ActionForm>
  );
}

export function BlockAccessForm({ userId }: { userId: number }) {
  return (
    <ActionForm action={blockAction.bind(null, userId)} button="Block login" question="Block this login? Open sessions end now.">
      <ReasonField id={`block-${userId}`} label="Reason (only Kinko's staff sees it)" />
    </ActionForm>
  );
}

export function UnblockAccessForm({ userId }: { userId: number }) {
  return (
    <ActionForm action={unblockAction.bind(null, userId)} button="Unblock login" tone="outline" question="Let this person log in again?">
      <ReasonField id={`unblock-${userId}`} />
    </ActionForm>
  );
}

export function BlockRequestForm({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(decideBlockAction.bind(null, id), { status: "idle" });
  const question = (data: FormData) => (data.get("decision") === "decline" ? "Reject this request?" : "Block this login? Open sessions end now.");
  return (
    <form onSubmit={keepFields(formAction, question)} className="space-y-3">
      <div>
        <label htmlFor={`request-${id}`} className="field-label">
          Reason <span className="font-normal text-[#6b6b6b]">(required to reject)</span>
        </label>
        <textarea id={`request-${id}`} name="reason" rows={2} maxLength={500} className="field" />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="decision" value="approve" disabled={pending} className="btn-kinko h-11! rounded-xl! text-sm!">
          Block login
        </button>
        <button type="submit" name="decision" value="decline" disabled={pending} className="btn-outline disabled:opacity-60">
          Reject
        </button>
      </div>
      <Feedback state={state} />
    </form>
  );
}
