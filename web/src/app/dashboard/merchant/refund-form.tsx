"use client";

import { useActionState, useState } from "react";
import { formatCurrency } from "@/lib/format";
import type { Charge, Mode } from "@/lib/kinko";
import { refundChargeAction, type RefundState } from "./actions";

const initialState: RefundState = { status: "idle" };

export function RefundForm({ charge, mode }: { charge: Charge; mode: Mode }) {
  const [open, setOpen] = useState(false);
  // One key per opened form: a double submit returns the same refund.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [state, formAction, pending] = useActionState(refundChargeAction.bind(null, charge.id, mode, idempotencyKey), initialState);
  const left = charge.amount_cents - charge.amount_refunded_cents;

  if (state.status === "refunded") {
    return <p className="text-xs font-semibold text-credit">Refunded {formatCurrency(state.amount_cents / 100, charge.currency)}</p>;
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-ghost text-xs">
        Refund
      </button>
    );
  }
  return (
    <form action={formAction} className="w-full space-y-2 rounded-xl bg-chip/60 p-3 sm:w-72">
      <div className="flex gap-2">
        <label className="sr-only" htmlFor={`refund-amount-${charge.id}`}>
          Amount
        </label>
        <input
          id={`refund-amount-${charge.id}`}
          name="amount"
          inputMode="decimal"
          placeholder={`${(left / 100).toFixed(2)} (all)`}
          className="field tabular-nums"
        />
        <label className="sr-only" htmlFor={`refund-reason-${charge.id}`}>
          Reason
        </label>
        <input id={`refund-reason-${charge.id}`} name="reason" maxLength={140} placeholder="Reason" className="field" />
      </div>
      {state.status === "error" && (
        <p role="alert" className="text-xs text-kinko">
          {state.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost text-xs">
          Close
        </button>
        <button type="submit" disabled={pending} className="btn-outline h-8 text-xs">
          {pending ? "Refunding…" : "Confirm refund"}
        </button>
      </div>
    </form>
  );
}
