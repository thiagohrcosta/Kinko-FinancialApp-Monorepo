import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { rails } from "../../../../test/api";
import { props, renderPage } from "../../../../test/render";
import StatementPage from "./page";

const entry = (id: number, entry_type: string, amount_cents: number, created_at: string) => ({
  id, entry_type, amount_cents, created_at, description: `Entry ${id}`, counterparty_name: null, counterparty_type: null, counterparty_sector: null, currency: "USD",
});
const link = (name: string) => screen.queryByRole("link", { name })?.getAttribute("href");

// Still December 31 in New York, already January in UTC.
beforeEach(() => vi.useFakeTimers({ now: new Date("2026-01-01T02:00:00Z"), toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

test("opens on the UTC month, grouped by UTC day, with exact totals", async () => {
  rails({
    "GET /accounts/transactions?month=2026-01": [
      entry(1, "credit", 10, "2026-01-01T01:30:00Z"),
      entry(2, "credit", 20, "2026-01-01T01:00:00Z"),
      entry(3, "debit", 5, "2026-01-01T00:30:00Z"),
      entry(4, "unknown", 999, "2026-01-02T00:30:00Z"),
    ],
  });
  await renderPage(StatementPage(props()));
  expect(screen.getByText("January 2026")).toBeTruthy();
  expect(screen.getByText("$0.30")).toBeTruthy();
  expect(screen.getByText("$0.25")).toBeTruthy();
  expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
  expect(link("Previous month")).toBe("/dashboard/statement?month=2025-12");
  expect(link("Next month")).toBeUndefined();
});

test("shows a past month, and the way back", async () => {
  rails({ "GET /accounts/transactions?month=2025-12": [] });
  await renderPage(StatementPage(props({}, { month: "2025-12" })));
  expect(screen.getByText("No transactions in December 2025.")).toBeTruthy();
  expect(link("Next month")).toBe("/dashboard/statement?month=2026-01");
});

test.each([["2026-02"], ["2025-13"], [["nonsense", "2025-12"]]])("%s is not a month to show: opens the current one", async (month) => {
  rails({ "GET /accounts/transactions?month=2026-01": [] });
  await renderPage(StatementPage(props({}, { month: month as string })));
  expect(screen.getByText("January 2026")).toBeTruthy();
});
