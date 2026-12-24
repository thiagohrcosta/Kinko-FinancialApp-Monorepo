"use client";

import { useState } from "react";
import type { InstallmentPlan } from "@/lib/credit-text";
import { CardPayment } from "./card-payment";

type Method = "account" | "card";

/** Lets the customer choose how to pay. `account` is rendered on the server (balance, QR code). */
export function PaymentMethods({
  code,
  currency,
  merchant,
  options,
  account,
}: {
  code: string;
  currency: string;
  merchant: string;
  options: InstallmentPlan[];
  account: React.ReactNode;
}) {
  const [method, setMethod] = useState<Method>("account");
  const [cardInProgress, setCardInProgress] = useState(false);
  const methods: { key: Method; label: string; hint: string }[] = [
    { key: "account", label: "Kinko account", hint: "Balance, QR code or payment code" },
    { key: "card", label: "Kinko credit card", hint: options.length > 1 ? `Up to ${options.length}x` : "One payment" },
  ];

  return (
    <div className="space-y-4">
      <fieldset disabled={cardInProgress} className="space-y-2">
        <legend className="field-label">How do you want to pay?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {methods.map((m) => (
            <label
              key={m.key}
              className={`cursor-pointer rounded-xl border p-3 text-sm transition has-focus-visible:ring-2 has-focus-visible:ring-kinko ${
                method === m.key ? "border-kinko bg-[#FFF5F5]" : "border-black/10 hover:border-kinko/40"
              }`}
            >
              <input type="radio" name="method" value={m.key} checked={method === m.key} onChange={() => setMethod(m.key)} className="sr-only" />
              <span className="block font-semibold">{m.label}</span>
              <span className="block text-xs text-muted">{m.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {method === "account" ? (
        account
      ) : (
        <CardPayment
          code={code}
          currency={currency}
          merchant={merchant}
          options={options}
          onProgress={setCardInProgress}
          onUseAccount={() => setMethod("account")}
        />
      )}
    </div>
  );
}
