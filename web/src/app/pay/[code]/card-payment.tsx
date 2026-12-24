"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import type { AuthorizationStatus } from "@/lib/credit";
import { clock, installmentsText, money, planLabel, type InstallmentPlan } from "@/lib/credit-text";
import { keepFields } from "@/lib/keep-fields";
import { useCountdown } from "@/lib/use-countdown";
import { startCardPayment, verifyCardCode, type CardStartState, type VerifyState } from "./actions";

const POLL_MS = 2000;

type Props = {
  code: string;
  currency: string;
  merchant: string;
  options: InstallmentPlan[];
  /** True while a code or an answer is pending: the method can't be switched. */
  onProgress: (inProgress: boolean) => void;
  onUseAccount: () => void;
};

/**
 * Pays with the Kinko credit card without any card data: the customer types
 * their account number, then a single-use code from their Kinko app, then
 * answers yes or no in the app.
 */
export function CardPayment(props: Props) {
  // A new key starts over with clean state ("Try again").
  const [round, setRound] = useState(0);
  return <CardPaymentRound key={round} {...props} onRestart={() => setRound((r) => r + 1)} />;
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
      {children}
    </p>
  );
}

function CardPaymentRound({ code, currency, merchant, options, onProgress, onUseAccount, onRestart }: Props & { onRestart: () => void }) {
  const [state, formAction, pending] = useActionState<CardStartState, FormData>(startCardPayment.bind(null, code), { status: "idle" });
  const [installments, setInstallments] = useState(1);
  const plan = options.find((o) => o.installments === installments) ?? options[0];

  const started = state.status === "started";
  useEffect(() => {
    onProgress(started);
    return () => onProgress(false);
  }, [started, onProgress]);

  if (state.status === "started") {
    return (
      <Authorization
        code={code}
        id={state.id}
        secondsLeft={state.secondsLeft}
        plan={state.plan}
        currency={currency}
        merchant={merchant}
        onRestart={onRestart}
      />
    );
  }

  if (state.status === "error" && state.noCard) {
    return (
      <div role="alert" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">{state.error}</p>
        <p>Choose another payment method: you can pay {merchant} from your Kinko account, with your balance, the QR code or the payment code.</p>
        <button type="button" onClick={onUseAccount} className="btn-kinko w-full">
          Pay from my Kinko account
        </button>
        <button type="button" onClick={onRestart} className="btn-ghost w-full">
          Use another account number
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={keepFields(formAction)} className="space-y-4">
      <div>
        <label htmlFor="account" className="field-label">
          Your Kinko account number
        </label>
        <input
          id="account"
          name="account"
          required
          defaultValue={state.status === "error" ? state.account : undefined}
          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          autoComplete="off"
          spellCheck={false}
          className="field font-mono"
        />
        <p className="mt-1 text-xs text-subtle">Never type a card number or a password here. We confirm the purchase in your Kinko app.</p>
      </div>
      <div>
        <label htmlFor="installments" className="field-label">
          Installments
        </label>
        <select
          id="installments"
          name="installments"
          value={installments}
          onChange={(e) => setInstallments(Number(e.target.value))}
          className="field"
        >
          {options.map((o) => (
            <option key={o.installments} value={o.installments}>
              {planLabel(o, currency)}
            </option>
          ))}
        </select>
      </div>
      <PlanSummary plan={plan} currency={currency} />
      {state.status === "error" && <Alert>{state.error}</Alert>}
      <button type="submit" disabled={pending} className="btn-kinko w-full">
        {pending ? "Contacting your Kinko app…" : "Continue"}
      </button>
    </form>
  );
}

function PlanSummary({ plan, currency }: { plan: InstallmentPlan; currency: string }) {
  return (
    <dl className="divide-y divide-black/5 border-y border-black/5 text-sm">
      <Line label="Installments">{installmentsText(plan, currency)}</Line>
      <Line label="Interest">{plan.interest_cents > 0 ? money(plan.interest_cents, currency) : "None"}</Line>
      <Line label="Total you pay">
        <strong>{money(plan.total_cents, currency)}</strong>
      </Line>
    </dl>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  );
}

type AuthorizationProps = {
  code: string;
  id: string;
  secondsLeft: number;
  plan: InstallmentPlan;
  currency: string;
  merchant: string;
  onRestart: () => void;
};

const ENDINGS: Partial<Record<AuthorizationStatus, string>> = {
  denied: "The purchase was not authorized in the Kinko app. Nothing was charged.",
  expired: "Time ran out before the purchase was authorized. Nothing was charged.",
  failed: "The purchase could not be completed. Nothing was charged. Open your Kinko app to check your card limit.",
};

function Authorization({ code, id, secondsLeft, plan, currency, merchant, onRestart }: AuthorizationProps) {
  const router = useRouter();
  const [verification, verifyAction, verifying] = useActionState<VerifyState, FormData>(verifyCardCode.bind(null, code, id), { status: "idle" });
  const [status, setStatus] = useState<AuthorizationStatus>("awaiting_code");
  const finished = status !== "awaiting_code" && status !== "awaiting_approval";
  const verified = verification.status === "verified";

  useEffect(() => {
    if (finished) return;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/checkout/${encodeURIComponent(code)}/card/${encodeURIComponent(id)}`);
        if (!res.ok || stopped) return;
        const body = (await res.json()) as { status: AuthorizationStatus; redirectTo: string | null };
        if (stopped) return;
        setStatus(body.status);
        if (body.status === "approved") {
          stopped = true;
          if (body.redirectTo) window.location.assign(body.redirectTo);
          else router.refresh();
        }
      } catch {
        // Offline for a moment: the next poll tries again.
      }
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [code, id, finished, router]);

  if (status === "approved") {
    return (
      <p role="status" className="rounded-xl bg-credit/12 px-3 py-4 text-center text-sm font-semibold text-credit">
        Purchase authorized. Taking you back to {merchant}…
      </p>
    );
  }

  const ending = ENDINGS[status] ?? (verification.status === "error" && verification.over ? verification.error : null);
  if (ending) {
    return (
      <div className="space-y-3">
        <Alert>{ending}</Alert>
        <button type="button" onClick={onRestart} className="btn-kinko w-full">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-muted">{planLabel(plan, currency)}</p>
      {verified ? (
        <WaitingForAnswer secondsLeft={verification.secondsLeft} merchant={merchant} />
      ) : (
        <form action={verifyAction} className="space-y-4">
          <CodeCountdown seconds={secondsLeft} />
          <div>
            <label htmlFor="authorization_code" className="field-label">
              6-digit code
            </label>
            <input
              id="authorization_code"
              name="authorization_code"
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              placeholder="000000"
              className="field text-center font-mono text-2xl tracking-[0.4em]"
            />
          </div>
          {verification.status === "error" && <Alert>{verification.error}</Alert>}
          <button type="submit" disabled={verifying} className="btn-kinko w-full">
            {verifying ? "Checking…" : "Confirm code"}
          </button>
        </form>
      )}
    </div>
  );
}

function CodeCountdown({ seconds }: { seconds: number }) {
  const left = useCountdown(seconds);
  return (
    <p className="text-center text-sm">
      Open your Kinko app and type the code shown there. It works once and expires in <strong className="tabular-nums">{clock(left)}</strong>.
    </p>
  );
}

function WaitingForAnswer({ secondsLeft, merchant }: { secondsLeft: number; merchant: string }) {
  const left = useCountdown(secondsLeft);
  return (
    <div role="status" className="space-y-2 rounded-xl bg-chip px-4 py-5 text-center">
      <span aria-hidden className="mx-auto block size-6 animate-spin rounded-full border-2 border-kinko border-t-transparent" />
      <p className="font-semibold">Now authorize the purchase in your Kinko app</p>
      <p className="text-sm text-muted">
        Check the store ({merchant}), the total and the installments, then answer Yes. This page continues by itself.{" "}
        <span className="tabular-nums">{clock(left)}</span>
      </p>
    </div>
  );
}
