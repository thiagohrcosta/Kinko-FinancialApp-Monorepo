"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/line-icons";

const LOCALE = "en-US";
const HIDE_KEY = "kinko:hide-balances";
const HIDE_EVENT = "kinko:hide-balances";

function format(value: number, currency: string) {
  return new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(value);
}

/** "Hide balances" preference, shared by every amount on the page and kept in this browser. */
function subscribe(callback: () => void) {
  window.addEventListener(HIDE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(HIDE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
function useHidden() {
  return useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(HIDE_KEY) === "1",
    () => false,
  );
}
function setHidden(hidden: boolean) {
  localStorage.setItem(HIDE_KEY, hidden ? "1" : "0");
  window.dispatchEvent(new Event(HIDE_EVENT));
}

/** Counts up to the value once (ease-out), unless the user prefers reduced motion. */
function useCountUp(target: number, duration = 1100) {
  const [value, setValue] = useState(target);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      setValue(target);
      return;
    }
    started.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || target === 0) return;

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

export function AnimatedAmount({
  value,
  currency = "USD",
  className = "",
}: {
  value: number;
  currency?: string;
  className?: string;
}) {
  const shown = useCountUp(value);
  const hidden = useHidden();
  return (
    <span className={`tabular-nums ${className}`} aria-label={hidden ? "Hidden amount" : format(value, currency)}>
      <span aria-hidden>{hidden ? "••••••" : format(shown, currency)}</span>
    </span>
  );
}

export function HideAmountsToggle() {
  const hidden = useHidden();
  return (
    <button
      type="button"
      onClick={() => setHidden(!hidden)}
      aria-pressed={hidden}
      aria-label={hidden ? "Show amounts" : "Hide amounts"}
      title={hidden ? "Show amounts" : "Hide amounts"}
      className="grid size-9 place-items-center rounded-full text-muted transition hover:bg-sakura-100 hover:text-kinko"
    >
      {hidden ? <EyeOffIcon className="size-5" /> : <EyeIcon className="size-5" />}
    </button>
  );
}
