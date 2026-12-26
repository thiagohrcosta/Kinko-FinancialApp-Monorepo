import { renderHook } from '@testing-library/react-native';

import { useLiveUpdates } from '@/hooks/use-live-updates';

class Socket {
  static all: Socket[] = [];
  sent: string[] = [];
  onopen = () => {};
  onclose = () => {};
  onmessage = (_: { data: string }) => {};
  constructor(public url: string) {
    Socket.all.push(this);
  }
  send(text: string) {
    this.sent.push(text);
  }
  close() {
    this.onclose();
  }
  receive(data: object) {
    this.onmessage({ data: JSON.stringify(data) });
  }
}

const last = () => Socket.all[Socket.all.length - 1];

beforeEach(() => {
  jest.useFakeTimers();
  Socket.all = [];
  global.WebSocket = Socket as never;
});
afterEach(() => jest.useRealTimers());

it('subscribes without the token in the URL, and reacts to every kind of news', () => {
  const update = jest.fn();
  renderHook(() => useLiveUpdates('jwt', update));
  expect(last().url).toBe('ws://localhost:3000/cable');
  last().onopen();
  expect(JSON.parse(JSON.parse(last().sent[0]).identifier)).toEqual({ channel: 'NotificationsChannel', token: 'jwt' });
  last().receive({ type: 'confirm_subscription' });
  last().receive({ type: 'ping', message: 123 });
  expect(update).not.toHaveBeenCalled();
  last().receive({ message: { type: 'balance_updated' } });
  last().receive({ message: { type: 'loan_offered' } });
  expect(update).toHaveBeenCalledTimes(2);
});

it('reconnects, waiting longer each time, and catches up', () => {
  const update = jest.fn();
  const { unmount } = renderHook(() => useLiveUpdates('jwt', update));
  last().close();
  jest.advanceTimersByTime(1000);
  expect(Socket.all).toHaveLength(2);
  last().close();
  jest.advanceTimersByTime(1000);
  expect(Socket.all).toHaveLength(2);
  jest.advanceTimersByTime(1000);
  last().receive({ type: 'confirm_subscription' });
  expect(update).toHaveBeenCalledTimes(1);
  unmount();
  jest.advanceTimersByTime(60_000);
  expect(Socket.all).toHaveLength(3);
});

it('needs a session', () => {
  renderHook(() => useLiveUpdates(null, jest.fn()));
  expect(Socket.all).toHaveLength(0);
});
