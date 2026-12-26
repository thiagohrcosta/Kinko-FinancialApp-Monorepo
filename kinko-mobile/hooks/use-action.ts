import { useCallback, useRef, useState } from 'react';

type Result = { kind: 'done' | 'error'; message: string } | null;

/** Runs one change at a time, however fast the person taps, and keeps what to say about it. */
export function useAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  /** change returns the message to show. Resolves to whether it worked. */
  const run = useCallback(async (change: () => Promise<string>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setResult(null);
    let next: NonNullable<Result>;
    try {
      next = { kind: 'done', message: await change() };
    } catch (error) {
      next = { kind: 'error', message: (error as Error).message };
    }
    running.current = false;
    setBusy(false);
    setResult(next);
    return next.kind === 'done';
  }, []);

  return { busy, result, run };
}
