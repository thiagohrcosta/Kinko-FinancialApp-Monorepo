"use client";

import { useState } from "react";
import { ActionForm, DecisionForm, ReasonField } from "../_components/staff-forms";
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
  return <ActionForm action={dismissAction.bind(null, id)} button="Dismiss" label={`Dismiss ${name}`} tone="outline" question={question} className="space-y-2" />;
}

/** Wraps the client table: its checkboxes are this form's fields. */
export function AssignForm({ managers, children }: { managers: { id: number; name: string }[]; children: React.ReactNode }) {
  // A new key empties the form: a client still ticked would move again with the next assignment.
  const [round, setRound] = useState(0);
  const question = (data: FormData) => {
    const count = data.getAll("client_ids").length;
    const manager = data.get("manager_id");
    if (count === 0 || manager === null) return null;
    const clients = `${count} ${count === 1 ? "client" : "clients"}`;
    return manager === "none" ? `Leave ${clients} without a manager?` : `Assign ${clients} to ${managers.find((m) => String(m.id) === manager)?.name}?`;
  };
  return (
    <ActionForm
      key={round}
      action={async (prev, data) => {
        const next = await assignAction(prev, data);
        if (next.status === "done") setRound((r) => r + 1);
        return next;
      }}
      button="Assign selected"
      question={question}
    >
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

export function BlockRequestForm({ id, name }: { id: string; name: string }) {
  return (
    <DecisionForm
      action={decideBlockAction.bind(null, id)}
      id={`request-${id}`}
      subject={`the login of ${name}`}
      approve="Block"
      decline="Don't block"
      warning=" Open sessions end now."
      reasonLabel="Reason (required not to block)"
    />
  );
}
