import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetApi } from "./api";

vi.mock("next/link", () => ({
  default: ({ href, children, scroll, ...rest }: React.ComponentProps<"a"> & { scroll?: boolean }) => {
    void scroll;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

/** What Next throws to leave a page. */
class Navigation extends Error {}

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/dashboard"),
  redirect: (url: string) => {
    throw new Navigation(`redirect:${url}`);
  },
  notFound: () => {
    throw new Navigation("notFound");
  },
  unstable_rethrow: (err: unknown) => {
    if (err instanceof Navigation) throw err;
  },
}));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), connection: async () => {} }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

beforeEach(() => {
  jar.clear();
  jar.set("kinko_token", "jwt");
  resetApi();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
