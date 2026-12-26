import { useCallback, useRef, useState } from 'react';

import { useOnReturn } from './use-on-return';

type State<T> = { load: () => Promise<T>; data: T | null; error: string | null };

/**
 * Loads when the screen appears, and again every time the person comes back to
 * it or to the app: tabs stay mounted, so a payment made elsewhere would leave an old balance.
 * What was loaded stays on screen meanwhile. `load` must be stable (useCallback);
 * a different one, such as another month, starts from nothing.
 */
export function useFocusedData<T>(load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ load, data: null, error: null });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    let next: Partial<State<T>>;
    try {
      next = { data: await load(), error: null };
    } catch (error) {
      next = { error: (error as Error).message };
    }
    // Only the last request counts: answers can arrive out of order.
    if (request !== latest.current) return;
    setState((current) => ({ load, data: current.load === load ? current.data : null, error: null, ...next }));
  }, [load]);

  useOnReturn(reload);

  const { data, error } = state.load === load ? state : { data: null, error: null };
  return { data, error, loading: data === null && error === null, reload };
}
