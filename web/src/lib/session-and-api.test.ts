import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";
import { calls, failure, rails } from "../../test/api";
import { login } from "@/app/(auth)/login/actions";
import { ExpiredNotice } from "@/app/(auth)/login/expired-notice";
import { GET as logout } from "@/app/auth/logout/route";
import { ApiError, authFetch, publicFetch } from "./api";
import { runAction } from "./form-state";
import { deleteSession, getSessionUser, getToken } from "./session";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const credentials = { email: " Ana@Kinko.test ", password: "secret" };
const user = (role: string) => ({ token: "new-jwt", user: { id: 7, email: "ana@kinko.test", full_name: "Ana", user_type: "individual", role } });

test("sends the token from the httpOnly cookie, and only from there", async () => {
  rails({ "GET /x": { ok: true } });
  expect(await authFetch("/api/v1/x")).toEqual({ ok: true });
  expect(calls[0].headers.Authorization).toBe("Bearer jwt");
  await deleteSession();
  await expect(authFetch("/api/v1/x")).rejects.toThrow("redirect:/login");
});

test("an expired or blocked session goes back to the login", async () => {
  rails({ "GET /x": failure(401, "x"), "GET /y": failure(403, "access_blocked") });
  await expect(authFetch("/api/v1/x")).rejects.toThrow("redirect:/auth/logout?expired=1");
  await expect(authFetch("/api/v1/y")).rejects.toThrow("redirect:/auth/logout?blocked=1");
});

test.each([
  [{ error: { message: "No", code: "nope", details: ["a"] } }, { message: "No", code: "nope", errors: ["a"] }],
  [{ error: { message: "No" } }, { message: "No", code: "", errors: [] }],
  [{ error: "Plain" }, { message: "Plain" }],
  [{ errors: ["a", "b"] }, { message: "a; b", errors: ["a", "b"] }],
  [{}, { message: "Request failed with status 422" }],
  ["<html>", { message: "Request failed with status 422" }],
])("understands every shape of error: %j", async (body, expected) => {
  rails({ "GET /x": { status: 422, body } });
  const error = await publicFetch("/api/v1/x").catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 422, ...expected });
});

test("logs in, keeps the session and opens the place where the person works", async () => {
  rails({ "POST /auth/login": user("general_manager") });
  await expect(login({}, form(credentials))).rejects.toThrow("redirect:/dashboard/management");
  expect(calls[0].body).toMatchObject({ email: "ana@kinko.test" });
  expect(await getToken()).toBe("new-jwt");
  await expect(login({}, form({ ...credentials, next: "/pay/KNK1" }))).rejects.toThrow("redirect:/pay/KNK1");
  await expect(login({}, form({ ...credentials, next: "https://evil.example" }))).rejects.toThrow("redirect:/dashboard/management");
});

test("explains why a login failed, without saying too much", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await login({}, new FormData())).toMatchObject({ error: expect.stringMatching(/both/) });
  for (const [reply, message] of [[failure(401, "x"), /Invalid email or password/], [failure(403, "access_blocked"), /blocked/], [failure(500, "x"), /couldn't reach/]] as const) {
    rails({ "POST /auth/login": reply });
    expect((await login({}, form(credentials))).error).toMatch(message);
  }
});

test("reads the user from the cookie, and survives a broken one", async () => {
  expect(await getSessionUser()).toBeNull();
  (await cookies()).set("kinko_user", JSON.stringify({ id: 7 }));
  expect(await getSessionUser()).toEqual({ id: 7 });
  (await cookies()).set("kinko_user", "{");
  expect(await getSessionUser()).toBeNull();
});

test("the logout route clears both cookies and passes the reason on", () => {
  const go = (query: string) => logout(new NextRequest(`http://localhost/auth/logout${query}`));
  expect(go("?expired=1").headers.get("location")).toBe("http://localhost/login?expired=1");
  const blocked = go("?blocked=1");
  expect(blocked.headers.get("location")).toBe("http://localhost/login?blocked=1");
  expect(blocked.cookies.getAll().map((c) => [c.name, c.value])).toEqual([["kinko_token", ""], ["kinko_user", ""]]);
});

test("the login page says why the person is there", async () => {
  const text = async (params: Record<string, string>) => (await ExpiredNotice({ searchParams: Promise.resolve(params) }))?.props.children;
  expect(await text({})).toBeUndefined();
  expect(await text({ expired: "1" })).toMatch(/expired/);
  expect(await text({ blocked: "1" })).toMatch(/blocked/);
});

test("the API address comes from the environment", async () => {
  vi.stubEnv("API_BASE_URL", "http://backend:3000");
  vi.resetModules();
  expect((await import("./api")).API_BASE_URL).toBe("http://backend:3000");
  vi.unstubAllEnvs();
  vi.stubEnv("API_BASE_URL", undefined);
  vi.resetModules();
  expect((await import("./api")).API_BASE_URL).toBe("http://localhost:3000");
  vi.unstubAllEnvs();
});

test("an API error without a code keeps its own message", async () => {
  expect(await runAction(async () => Promise.reject(new ApiError("Too old", 422)))).toEqual({ status: "error", error: "Too old" });
});
