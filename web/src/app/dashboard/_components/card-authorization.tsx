"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { CardAuthorization } from "@/lib/credit";
import { clock, installmentsText, lateInvoiceText, money } from "@/lib/credit-text";
import { useCountdown } from "@/lib/use-countdown";
import { decideAuthorizationAction, type DecisionState } from "../card/actions";

const POLL_MS = 3000;

type Live = CardAuthorization & { secondsLeft: number };
type Answer = { hasCard: boolean; authorization: Live | null };

/**
 * Kinko asks the card's owner to authorize a purchase, wherever they are in
 * the dashboard: first the single-use code, then the order to approve.
 */
export function CardAuthorizationPrompt() {
  const router = useRouter();
  const [live, setLive] = useState<Live | null>(null);
  const [result, setResult] = useState<DecisionState | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/card-authorizations");
          if (stopped || res.redirected || res.status === 401) return; // session over: stop asking
          if (res.ok) {
            const body = (await res.json()) as Answer;
            if (stopped || !body.hasCard) return;
            setLive(body.authorization);
          }
        } catch {
          // Offline for a moment: try again on the next round.
        }
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  if (result) {
    return (
      <Sheet title={result.ok ? "Purchase authorized" : result.denied ? "Purchase refused" : "Purchase not completed"}>
        <p role="status" className="text-sm text-muted">
          {result.message}
        </p>
        <button
          type="button"
          autoFocus
          onClick={() => {
            setResult(null);
            setLive(null);
            router.refresh();
          }}
          className="btn-kinko w-full"
        >
          Close
        </button>
      </Sheet>
    );
  }
  if (!live) return null;
  // The key restarts the countdown when the request moves to the next step.
  return live.code ? (
    <CodeStep key={`${live.id}-code`} live={live} code={live.code} onResult={setResult} />
  ) : (
    <ApproveStep key={`${live.id}-approve`} live={live} onResult={setResult} />
  );
}

function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => e.preventDefault()} // Esc must not hide a purchase waiting for an answer
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-white p-6 text-ink shadow-2xl backdrop:bg-black/50"
    >
      <div className="space-y-4">
        <h2 className="text-lg font-bold">{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

function useDecision(id: string, onResult: (r: DecisionState) => void) {
  const [pending, startTransition] = useTransition();
  const decide = (decision: "approve" | "deny") =>
    startTransition(async () => {
      onResult(await decideAuthorizationAction(id, decision));
    });
  return { pending, decide };
}

type StepProps = { live: Live; onResult: (r: DecisionState) => void };

function CodeStep({ live, code, onResult }: StepProps & { code: string }) {
  const left = useCountdown(live.secondsLeft);
  const { pending, decide } = useDecision(live.id, onResult);
  return (
    <Sheet title="Your purchase code">
      <p className="text-sm text-muted">
        {live.merchant_name} · {money(live.amount_cents, live.currency)}
      </p>
      <p className="rounded-xl bg-chip py-4 text-center font-mono text-4xl font-bold tracking-[0.2em]" aria-label={code.split("").join(" ")}>
        {code.slice(0, 3)} {code.slice(3)}
      </p>
      <p className="text-sm">
        Type it on Kinko&apos;s secure payment page. It works once and expires in <strong className="tabular-nums">{clock(left)}</strong>.
      </p>
      <p className="text-xs text-muted">Don&apos;t send this code to anyone. Kinko never asks for it by phone, email or message.</p>
      <button type="button" disabled={pending} onClick={() => decide("deny")} className="btn-ghost w-full">
        It&apos;s not me, cancel
      </button>
    </Sheet>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function ApproveStep({ live, onResult }: StepProps) {
  const left = useCountdown(live.secondsLeft);
  const { pending, decide } = useDecision(live.id, onResult);
  const { plan, currency } = live;
  return (
    <Sheet title={`Payment requested by ${live.merchant_name}`}>
      <dl className="divide-y divide-black/5 border-y border-black/5 text-sm">
        <Row label="Order">{live.description}</Row>
        <Row label="Order amount">{money(live.amount_cents, currency)}</Row>
        <Row label="Payment method">Credit card, {plan.installments}x</Row>
        <Row label="Installments">
          {installmentsText(plan, currency)}
          <span className="block text-xs font-normal text-muted">{plan.interest_cents > 0 ? "with interest" : "without interest"}</span>
        </Row>
        {plan.interest_cents > 0 && <Row label="Interest">{money(plan.interest_cents, currency)}</Row>}
        <Row label="Total you pay">
          <span className="text-base font-bold">{money(plan.total_cents, currency)}</span>
        </Row>
        <Row label="Available card limit">{money(live.available_cents, currency)}</Row>
      </dl>
      <p className="text-xs text-muted">{lateInvoiceText(live.terms)}</p>
      {!live.within_limit && (
        <p role="alert" className="rounded-xl bg-[#FFF5F5] px-3 py-2 text-sm text-kinko">
          This purchase is larger than your available card limit.
        </p>
      )}
      <p className="font-semibold">Authorize this purchase on your credit card?</p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={pending} onClick={() => decide("deny")} className="btn-outline h-[50px]">
          No
        </button>
        <button type="button" disabled={pending || !live.within_limit} onClick={() => decide("approve")} className="btn-kinko">
          {pending ? "Wait…" : "Yes, authorize"}
        </button>
      </div>
      <p className="text-center text-xs text-subtle tabular-nums">Expires in {clock(left)}</p>
    </Sheet>
  );
}
