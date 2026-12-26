import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { failure, rails } from "../../../../../test/api";
import { AT } from "../../../../../test/data";
import { props, renderPage } from "../../../../../test/render";
import ApplicationPage from "./[id]/page";

const score = {
  version: 1,
  score: 61,
  points: { regular_income: 20, brand_new: 3 },
  penalties: { late_loan_installments: 10, negative_balance: 0, other: 2 },
  inputs: { average_monthly_income_cents: 5_000_00, average_balance_cents: 900_00, account_age_months: 5, months_with_income: 5 },
  flags: { insufficient_history: true },
  suggested_limit_cents: 1_000_00,
  months: [{ month: "2026-01", income_cents: 5_000_00, spending_cents: 4_000_00 }],
};
const application = {
  id: "a1", status: "pending", due_day: 10, applicant_name: "Bo Shop", card_limit_cents: null, overdraft_limit_cents: null, decision_reason: null, decided_by: null,
  decided_at: null, created_at: AT, can_decide: true, allowed_limits_cents: [0, 1_000_00], score, account: { status: "active", balance_cents: 1_00, opened_at: AT },
  applicant: { name: "Bo", email: "bo@kinko.test", user_type: "business", business_name: "Shop", business_sector: "Retail", city: "Austin", state: "TX", customer_since: AT },
};
const show = (over = {}) => {
  rails({ "GET /admin/credit_applications/a1": { ...application, ...over } });
  return renderPage(ApplicationPage(props({ id: "a1" })));
};
const row = (label: string) => screen.getByText(label, { selector: "dt" }).nextSibling?.textContent;

test("explains the score, late loan installments included", async () => {
  await show();
  expect(row("Late loan installments")).toBe("−10");
  expect(row("other")).toBe("−2");
  expect(screen.queryByText("Negative balance")).toBeNull();
  expect(row("Months with income")).toBe("20 / 25");
  expect(row("brand_new")).toBe("3 / ?");
  expect(row("City")).toBe("Austin, TX");
  expect(row("Sector")).toBe("Retail");
  expect(screen.getByRole("note").textContent).toMatch(/Less than 6 months/);
  expect(screen.getByText("January 2026")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Approve/ })).toBeTruthy();
});

test("nobody decides their own request", async () => {
  await show({ can_decide: false, applicant: { ...application.applicant, business_sector: null, city: null, state: null }, score: { ...score, flags: { insufficient_history: false }, months: [] } });
  expect(screen.getByText(/another admin has to decide/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(row("City")).toBe("—");
  expect(screen.getByText("No movements.")).toBeTruthy();
});

test("shows what was decided, and by whom", async () => {
  const { unmount } = await show({ can_decide: false, status: "approved", card_limit_cents: 1_000_00, overdraft_limit_cents: 0, decision_reason: "Salary", decided_by: "Gus", decided_at: AT });
  expect([row("Card limit"), row("Overdraft limit"), row("Reason"), row("Decided by")]).toEqual(["$1,000.00", "$0.00", "Salary", "Gus"]);
  unmount();
  await show({ can_decide: false, status: "declined" });
  expect([row("Card limit"), row("Overdraft limit"), row("Reason"), row("Decided by"), row("Decided on")]).toEqual(Array(5).fill("—"));
});

test("for anyone else the page doesn't exist", async () => {
  rails({ "GET /admin/credit_applications/a1": failure(404, "resource_missing") });
  await expect(renderPage(ApplicationPage(props({ id: "a1" })))).rejects.toThrow("notFound");
});
