"use client";

import { useState } from "react";
import { money, percent } from "@/lib/credit-text";
import type { LoanTerms } from "@/lib/loans";
import { LOAN_KINDS } from "@/lib/staff-text";

/** What a client asks for, or a manager offers. */
export function LoanFields({ terms }: { terms: LoanTerms }) {
  const [kind, setKind] = useState(terms.products[0].kind);
  const product = terms.products.find((p) => p.kind === kind) ?? terms.products[0];
  return (
    <>
      <div>
        <label htmlFor="loan-kind" className="field-label">
          Product
        </label>
        <select id="loan-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="field">
          {terms.products.map((p) => (
            <option key={p.kind} value={p.kind}>
              {LOAN_KINDS[p.kind]} · {percent(p.monthly_rate_bps)} a month
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="loan-amount" className="field-label">
            Amount ({money(product.min_cents)} to {money(product.max_cents)})
          </label>
          <input id="loan-amount" name="amount" inputMode="decimal" required placeholder="2,500.00" className="field" />
        </div>
        <div>
          <label htmlFor="loan-months" className="field-label">
            Months ({product.min_months} to {product.max_months})
          </label>
          <input id="loan-months" name="months" type="number" required min={product.min_months} max={product.max_months} defaultValue={12} className="field" />
        </div>
      </div>
      <div>
        <label htmlFor="loan-purpose" className="field-label">
          {kind === "financing" ? "What it pays for" : "Purpose"}
        </label>
        <input id="loan-purpose" name="purpose" required maxLength={140} className="field" />
      </div>
    </>
  );
}
