"use client";

import { useActionState, useState } from "react";
import { ordinal } from "@/lib/credit-text";
import { keepFields } from "@/lib/keep-fields";
import { OverdraftWarning, type OverdraftInfo } from "../_components/overdraft-warning";
import { applyAction, payInvoiceAction, saveCardSettingsAction, type FormState } from "./actions";

const initialState: FormState = { status: "idle" };

function Feedback({ state }: { state: FormState }) {
  if (state.status === "error") {
    return (
      <p role="alert" className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
        {state.error}
      </p>
    );
  }
  if (state.status === "done") {
    return (
      <p role="status" className="rounded-xl bg-credit/12 px-3 py-2 text-sm text-credit">
        {state.message}
      </p>
    );
  }
  return null;
}

function DueDaySelect({ days, defaultValue }: { days: number[]; defaultValue?: number }) {
  return (
    <div>
      <label htmlFor="due_day" className="field-label">
        Invoice due day
      </label>
      <select id="due_day" name="due_day" defaultValue={defaultValue} className="field">
        {days.map((d) => (
          <option key={d} value={d}>
            {ordinal(d)} of the month
          </option>
        ))}
      </select>
    </div>
  );
}

export function ApplyForm({ dueDays }: { dueDays: number[] }) {
  const [state, formAction, pending] = useActionState(applyAction, initialState);
  return (
    <form onSubmit={keepFields(formAction)} className="space-y-4">
      <DueDaySelect days={dueDays} defaultValue={10} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="agree" required className="mt-0.5 size-4 accent-[#d01c1c]" />
        <span>I read the terms on this page and I agree that Kinko analyzes the last 24 months of my account.</span>
      </label>
      <Feedback state={state} />
      <button type="submit" disabled={pending} className="btn-kinko w-full">
        {pending ? "Sending…" : "Request card and overdraft"}
      </button>
    </form>
  );
}

export function CardSettingsForm({ dueDays, dueDay, autopay }: { dueDays: number[]; dueDay: number; autopay: boolean }) {
  const [state, formAction, pending] = useActionState(saveCardSettingsAction, initialState);
  return (
    <form onSubmit={keepFields(formAction)} className="space-y-4">
      <DueDaySelect days={dueDays} defaultValue={dueDay} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="autopay" defaultChecked={autopay} className="mt-0.5 size-4 accent-[#d01c1c]" />
        <span>
          Pay my invoices automatically on the due day
          <span className="block text-xs text-muted">
            Taken from your Kinko account, using the overdraft if needed. If there isn&apos;t enough for the whole invoice, nothing is taken.
          </span>
        </span>
      </label>
      <Feedback state={state} />
      <button type="submit" disabled={pending} className="btn-outline w-full">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

type PayInvoiceProps = { invoiceId: string; outstandingCents: number; overdraft: OverdraftInfo };

export function PayInvoiceForm(props: PayInvoiceProps) {
  // A new round has a new idempotency key: a double click pays once, a second payment is possible.
  const [round, setRound] = useState(0);
  return <PayInvoiceRound key={round} {...props} onAgain={() => setRound((r) => r + 1)} />;
}

function PayInvoiceRound({ invoiceId, outstandingCents, overdraft, onAgain }: PayInvoiceProps & { onAgain: () => void }) {
  const [amount, setAmount] = useState((outstandingCents / 100).toFixed(2));
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [state, formAction, pending] = useActionState(payInvoiceAction.bind(null, invoiceId, idempotencyKey), initialState);

  if (state.status === "done") {
    return (
      <div className="space-y-3">
        <Feedback state={state} />
        {outstandingCents > 0 && (
          <button type="button" onClick={onAgain} className="btn-outline w-full">
            Make another payment
          </button>
        )}
      </div>
    );
  }
  return (
    <form onSubmit={keepFields(formAction)} className="space-y-4">
      <div>
        <label htmlFor="amount" className="field-label">
          Amount (USD)
        </label>
        <input
          id="amount"
          name="amount"
          required
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="field text-lg font-bold tabular-nums"
        />
        <p className="mt-1 text-xs text-subtle">You can pay before the due date, in full or in part. It comes from your Kinko account.</p>
      </div>
      <OverdraftWarning amount={amount} info={overdraft} />
      <Feedback state={state} />
      <button type="submit" disabled={pending} className="btn-kinko w-full">
        {pending ? "Paying…" : "Pay invoice"}
      </button>
    </form>
  );
}
