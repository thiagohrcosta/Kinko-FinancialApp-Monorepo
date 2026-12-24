"use client";

import { useActionState } from "react";
import { keepFields } from "@/lib/keep-fields";
import type { FormState } from "@/lib/form-state";

export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

const idle: FormState = { status: "idle" };

export function Feedback({ state }: { state: FormState }) {
  if (state.status === "idle") return null;
  const error = state.status === "error";
  return (
    <p role={error ? "alert" : "status"} className={`rounded-xl px-3 py-2 text-sm ${error ? "bg-[#FFF5F5] text-kinko" : "bg-credit/12 text-[#0f7a37]"}`}>
      {error ? state.error : state.message}
    </p>
  );
}

/** Any staff form: keeps what was typed, asks before sending, shows the result. */
export function ActionForm({
  action,
  button,
  question,
  tone = "primary",
  className = "space-y-3",
  children,
}: {
  action: FormAction;
  button: string;
  question?: string;
  tone?: "primary" | "outline";
  className?: string;
  children?: React.ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form onSubmit={keepFields(formAction, () => question ?? null)} className={className}>
      {children}
      <button type="submit" disabled={pending} className={tone === "primary" ? "btn-kinko h-11! rounded-xl! text-sm!" : "btn-outline disabled:opacity-60"}>
        {pending ? "Saving…" : button}
      </button>
      <Feedback state={state} />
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
