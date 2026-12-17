"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/line-icons";
import { currencyFormatter } from "@/lib/format";

const HIDE_KEY = "kinko:hide-balances";
const HIDE_EVENT = "kinko:hide-balances";
const MASK = "••••••";

/*
 * "Hide balances" preference, shared by every amount on the page and kept in this browser.
 * The value is cached in memory: getSnapshot runs on every render of every subscriber, and
 * reading localStorage there would hit synchronous storage each time.
 */
let hiddenCache: boolean | null = null;

function readHidden() {
  if (hiddenCache === null) {
    try {
      hiddenCache = localStorage.getItem(HIDE_KEY) === "1";
    } catch {
      hiddenCache = false; // storage blocked (e.g. privacy mode)
    }
  }
  return hiddenCache;
}

function subscribe(callback: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== HIDE_KEY) return;
    hiddenCache = null; // changed in another tab: read it again
    callback();
  };
  window.addEventListener(HIDE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(HIDE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

function useHidden() {
  return useSyncExternalStore(subscribe, readHidden, () => false);
}

function setHidden(hidden: boolean) {
  hiddenCache = hidden;
  try {
    localStorage.setItem(HIDE_KEY, hidden ? "1" : "0");
  } catch {
    // not persisted, but still applied to this page
  }
  window.dispatchEvent(new Event(HIDE_EVENT));
}

const DURATION = 1100;

/**
 * Counts up to the value once (ease-out), unless the user prefers reduced motion.
 * The animation writes each frame straight into the text node instead of going through
 * React state: ~60 values a second would otherwise mean ~60 re-renders a second.
 * The server-rendered text is already the final value, so React and the DOM agree
 * again when the animation ends.
 */
export function AnimatedAmount({
  value,
  currency = "USD",
  className = "",
}: {
  value: number;
  currency?: string;
  className?: string;
}) {
  const hidden = useHidden();
  const textRef = useRef<HTMLSpanElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (value === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const fmt = currencyFormatter(currency);
    // Update the text node React rendered (not textContent, which would replace it),
    // and leave it alone while the amounts are masked.
    const write = (v: number) => {
      const node = textRef.current?.firstChild;
      if (node && node.nodeValue !== MASK) node.nodeValue = fmt.format(v);
    };

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      write(value * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // If value changes mid-animation, React has already written the new text: just stop.
    return () => cancelAnimationFrame(frame);
  }, [value, currency]);

  const formatted = currencyFormatter(currency).format(value);
  return (
    <span className={`tabular-nums ${className}`} aria-label={hidden ? "Hidden amount" : formatted}>
      <span ref={textRef} aria-hidden>
        {hidden ? MASK : formatted}
      </span>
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
