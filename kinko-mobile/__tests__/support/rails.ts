import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

type Reply = { status: number; body: unknown } | { failure: string };
type Call = { route: string; body: unknown; token: unknown };

export const calls: Call[] = [];
let replies: Record<string, unknown> = {};

/** What Rails answers: { 'GET /loans': json }. A function runs on each request. */
export function rails(routes: Record<string, unknown>) {
  Object.assign(replies, routes);
}

export const failure = (status: number, code: string): Reply => ({ status, body: { error: { type: 'x', code, message: `raw ${code}`, param: null } } });
export const offline = (code = 'ERR_NETWORK'): Reply => ({ failure: code });
export const sent = (route: string) => calls.filter((c) => c.route === route).map((c) => c.body);

export function resetRails() {
  calls.length = 0;
  replies = {};
}

export async function answer(config: InternalAxiosRequestConfig) {
  const query = new URLSearchParams(config.params).toString();
  const route = `${config.method!.toUpperCase()} ${config.url}${query && `?${query}`}`;
  calls.push({ route, body: config.data === undefined ? undefined : JSON.parse(config.data), token: config.headers.Authorization });
  if (!(route in replies)) throw new Error(`Rails has no answer for ${route}`);
  const found = replies[route];
  const reply = (typeof found === 'function' ? await found() : found) as Reply;
  if (reply && typeof reply === 'object' && 'failure' in reply) throw new AxiosError('failed', reply.failure, config);
  const { status, body } = reply && typeof reply === 'object' && 'body' in reply ? reply : { status: 200, body: reply };
  const response = { status, statusText: '', headers: {}, config, data: body };
  if (status >= 400) throw new AxiosError('refused', 'ERR_BAD_RESPONSE', config, null, response);
  return response;
}
