"use client";

import { useActionState } from "react";
import type { CardSettings } from "@/lib/kinko";
import { keepFields } from "@/lib/keep-fields";
import { saveCardSettingsAction, type CardSettingsState } from "../actions";
import { CARD_CHOICES } from "../card-choices";

const initialState: CardSettingsState = { status: "idle" };

export function CardSettingsForm({ settings }: { settings: CardSettings }) {
  const [state, formAction, pending] = useActionState(saveCardSettingsAction, initialState);
  return (
    <form onSubmit={keepFields(formAction)} className="space-y-4">
      <div>
        <h2 className="font-bold">Accept the Kinko credit card</h2>
        <p className="mt-1 text-sm text-muted">The default for your new charges. The API can change it on each charge.</p>
      </div>
      <div>
        <label htmlFor="max_installments" className="field-label">
          Credit card
        </label>
        <select id="max_installments" name="max_installments" defaultValue={settings.max_installments} className="field">
          {CARD_CHOICES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="space-y-2 text-sm">
        <legend className="field-label">Installments</legend>
        {[
          ["true", "Interest-free for the customer"],
          ["false", "With interest: the customer pays 1% a month"],
        ].map(([value, label]) => (
          <label key={value} className="flex items-center gap-2">
            <input
              type="radio"
              name="interest_free"
              value={value}
              defaultChecked={String(settings.interest_free_installments) === value}
              className="size-4 accent-[#d01c1c]"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {state.status === "error" && (
        <p role="alert" className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
          {state.error}
        </p>
      )}
      {state.status === "saved" && (
        <p role="status" className="rounded-xl bg-credit/12 px-3 py-2 text-sm text-credit">
          Saved. New charges use these settings.
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-kinko w-full">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
