"use client";

import { useActionState } from "react";
import type { CheckoutActionState } from "./actions";

const initialState: CheckoutActionState = { status: "idle" };

/** Runs a checkout server action (pay or simulate); the action redirects back to the merchant. */
export function CheckoutButton({
  action,
  label,
  pendingLabel,
  disabled = false,
}: {
  action: () => Promise<CheckoutActionState>;
  label: string;
  pendingLabel: string;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="space-y-3">
      {state.status === "error" && (
        <p role="alert" className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={disabled || pending} className="btn-kinko w-full">
        {pending ? pendingLabel : label}
      </button>
    </form>
  );
}
