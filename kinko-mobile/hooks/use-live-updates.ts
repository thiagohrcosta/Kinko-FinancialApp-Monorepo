import { useEffect, useRef } from 'react';

import { API_BASE_URL } from '@/services/api';

const MAX_DELAY_MS = 30_000;

/**
 * Calls onUpdate when the backend says something changed (a deposit, a loan
 * offer, a blocked account). It only says so: the screen asks the API again.
 * The token goes inside the subscription, never in the URL, where servers and
 * proxies would log it.
 */
export function useLiveUpdates(token: string | null, onUpdate: () => void) {
  const callback = useRef(onUpdate);
  useEffect(() => {
    callback.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!token) return;
    const identifier = JSON.stringify({ channel: 'NotificationsChannel', token });
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    let stopped = false;

    function connect() {
      socket = new WebSocket(`${API_BASE_URL.replace(/^http/, 'ws')}/cable`);
      socket.onopen = () => socket.send(JSON.stringify({ command: 'subscribe', identifier }));
      socket.onmessage = (event) => {
        const { type, message } = JSON.parse(event.data);
        if (type === 'confirm_subscription') {
          // Something may have happened while there was no connection.
          if (attempts > 0) callback.current();
          attempts = 0;
        }
        if (message?.type) callback.current();
      };
      socket.onclose = () => {
        if (stopped) return;
        timer = setTimeout(connect, Math.min(1000 * 2 ** attempts, MAX_DELAY_MS));
        attempts += 1;
      };
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.close();
    };
  }, [token]);
}
