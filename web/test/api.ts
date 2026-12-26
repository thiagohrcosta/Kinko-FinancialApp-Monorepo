import { vi } from "vitest";

type Reply = { status: number; body: unknown };
type Call = { method: string; path: string; body: unknown; headers: Record<string, string> };

export const calls: Call[] = [];
let replies: Record<string, unknown> = {};

/** Rails, as the web server sees it: "POST /loans" → the JSON it answers. */
export function rails(routes: Record<string, unknown>) {
  replies = { ...replies, ...routes };
}

export const failure = (status: number, code: string, message = code): Reply => ({ status, body: { error: { type: "x", code, message, param: null } } });

const isReply = (value: unknown): value is Reply => typeof value === "object" && value !== null && "status" in value && "body" in value;

export function resetApi() {
  calls.length = 0;
  replies = {};
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    const { pathname, search } = new URL(url);
    const method = init.method ?? "GET";
    const path = pathname.replace("/api/v1", "") + search;
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: init.headers as Record<string, string> });
    const reply = replies[`${method} ${path}`];
    if (reply === undefined) throw new Error(`Rails has no answer for ${method} ${path}`);
    const { status, body } = isReply(reply) ? reply : { status: 200, body: reply };
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  });
}

export const sent = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path).map((c) => c.body);
