"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";

const NoticeContext = createContext<(message: string) => void>(() => {});

/** Tells the person what just happened, even when the form that did it is gone. */
export const useNotice = () => useContext(NoticeContext);

type NoticeState = { id: number; message: string };

// The URL is read here, and not in the provider, because the layout is prerendered
// before the URL is known. A notice only exists after an action in the browser.
function Notice({ message, onClose }: { message: string; onClose: () => void }) {
  const pathname = usePathname();
  const [shownAt] = useState(pathname);
  const left = pathname !== shownAt;

  useEffect(() => {
    if (left) onClose();
  }, [left, onClose]);

  if (left) return null;
  return (
    <p className="pointer-events-auto flex items-center gap-4 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-lg">
      {message}
      <button type="button" onClick={onClose} className="font-semibold underline">
        Dismiss
      </button>
    </p>
  );
}

/**
 * Lives in the layout: a change refreshes the page, which can remove the form
 * together with its own message. The notice stays until it is dismissed, or
 * until the person goes to another page.
 */
export function NoticeProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [actions] = useState(() => ({
    show: (message: string) => setNotice((last) => ({ id: (last?.id ?? 0) + 1, message })),
    close: () => setNotice(null),
  }));

  return (
    <NoticeContext value={actions.show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-5">
        {notice !== null ? <Notice key={notice.id} message={notice.message} onClose={actions.close} /> : null}
      </div>
    </NoticeContext>
  );
}
