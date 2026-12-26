import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { failure, rails, sent } from "../../../../test/api";
import { AT, aging, blockRequest, clientRow, portfolio, profile, staffLoan, terms } from "../../../../test/data";
import { props, renderPage } from "../../../../test/render";
import { addInteractionAction, changeLimitsAction, decideCreditAction, decideLoanAction, offerLoanAction } from "./actions";
import { parseListParams } from "../_components/client-list";
import ClientPage from "./clients/[id]/page";
import ClientsPage from "./clients/page";
import CollectionsPage from "./collections/page";
import { OfferLoanForm } from "./forms";
import PortfolioPage from "./page";

const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const show = (over: Parameters<typeof profile>[0] = {}) => {
  rails({ "GET /portfolio/clients/7": profile(over) });
  return renderPage(ClientPage(props({ id: "7" })));
};
const idle = { status: "idle" } as const;
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

test("an empty day says so", async () => {
  rails({ "GET /portfolio/overview?days=30": portfolio() });
  await renderPage(PortfolioPage(props()));
  for (const text of ["No requests waiting.", "Nothing to follow up today.", "Every client with a balance already has a credit product."]) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByText("What I closed")).toBeNull();
});

test("a busy day: decisions, promises, opportunities and results", async () => {
  const person = { client_id: 7, client_name: "Ana Client" };
  rails({
    "GET /portfolio/overview?days=90": portfolio({
      days: 90,
      overdue_cents: 100_00,
      performance: { contracts: 2, loans: 1, loan_volume_cents: 400_00, cards: 1, card_volume_cents: 0, contacts: 4 },
      work: {
        applications: [{ ...person, created_at: AT }],
        loan_requests: [{ ...person, amount_cents: 400_00, created_at: AT }],
        follow_ups: [{ ...person, id: 1, body: "Will pay", follow_up_on: "2026-01-10", promised_cents: 200_00 }, { ...person, client_name: "Bo", id: 2, body: "Call", follow_up_on: "2026-01-10", promised_cents: null }],
        offers_waiting: 1,
        waiting_for_general_manager: 2,
      },
      opportunities: [{ ...person, balance_cents: 900_00 }],
    }),
    "POST /portfolio/interactions/1/completion": {},
  });
  await renderPage(PortfolioPage(props({}, { days: "90" })));
  expect(screen.getByText(/asked for a loan of \$400/)).toBeTruthy();
  expect(screen.getByText(/promised \$200\.00/)).toBeTruthy();
  expect(screen.getByText(/1 offer with clients · 2 items with the general manager/)).toBeTruthy();
  await click("Follow-up with Ana Client done");
  expect(await screen.findByText("Done.", { selector: "[role=status] p" })).toBeTruthy();
});

test("the client list searches, filters and pages", async () => {
  rails({
    "GET /portfolio/clients?q=an&filter=overdue&page=2": {
      data: [clientRow({ overdue_cents: 50_00, days_late: 1, user_type: "business", access_blocked: true })], page: 2, per_page: 1, total: 3,
    },
    "GET /portfolio/clients?filter=all&page=1": { data: [], page: 1, per_page: 25, total: 0 },
  });
  await renderPage(ClientsPage(props({}, { q: "an", filter: "overdue", page: "2" })));
  expect(screen.getByText("Login blocked", { selector: "td span" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Previous" }).getAttribute("href")).toBe("/dashboard/portfolio/clients?q=an&filter=overdue");
  expect(screen.getByRole("link", { name: "Next" }).getAttribute("href")).toBe("/dashboard/portfolio/clients?q=an&filter=overdue&page=3");
  expect(screen.queryByRole("link", { name: "No manager" })).toBeNull();
  await renderPage(ClientsPage(props({}, { filter: "nonsense" })));
  expect(screen.getByText("No clients here.")).toBeTruthy();
});

test("a repeated parameter uses its first value", () => {
  expect(parseListParams({ q: ["an", "bo"], page: "-3" })).toEqual({ q: "an", filter: "all", page: 1, manager_id: "" });
});

test("collections: who to call, the last contact and the next step", async () => {
  const row = { client_id: 7, client_name: "Ana Client", phone: "555", overdue_cents: 80_00, days_late: 40, bucket: "31-60", debts: [{ kind: "loan", amount_cents: 80_00, days_late: 40 }] };
  rails({
    "GET /portfolio/collections": {
      total_cents: 80_00, clients: 3, aging,
      data: [
        { ...row, manager: "Mia", last_contact_at: AT, next_step: { on: "2026-01-12", promised_cents: 80_00 } },
        { ...row, client_id: 8, manager: null, last_contact_at: null, next_step: null },
        { ...row, client_id: 9, manager: null, last_contact_at: AT, next_step: { on: "2026-01-13", promised_cents: null } },
      ],
    },
  });
  await renderPage(CollectionsPage());
  expect(screen.getByText("promised $80.00")).toBeTruthy();
  expect(screen.getByText("Never")).toBeTruthy();
  rails({ "GET /portfolio/collections": { total_cents: 0, clients: 0, aging, data: [] } });
  await renderPage(CollectionsPage());
  expect(screen.getByText("Nobody is late.")).toBeTruthy();
});

test("a new client: nothing recorded, nothing offered", async () => {
  await show({ score: { ...profile().score, flags: { insufficient_history: true } } as never });
  for (const text of ["No loans yet.", "No contact recorded yet.", "Up to date", /Less than 6 months/, /no account manager/]) expect(screen.getByText(text)).toBeTruthy();
});

test("a client in trouble shows everything the manager needs", async () => {
  await show({
    client: { ...profile().client, user_type: "business", business_sector: "Retail", manager: { id: 3, name: "Mia" } },
    account: { status: "blocked", balance_cents: -10_00, overdraft_limit_cents: 1_000_00, opened_at: AT },
    card: { status: "blocked", limit_cents: 1_000_00, debt_cents: 500_00, available_cents: 0, due_day: 10 },
    overdue: { overdue_cents: 80_00, days_late: 40, bucket: "31-60", debts: [] },
    access: { blocked: true, blocked_at: AT, reason: "Stolen", requests: [blockRequest({ status: "rejected", decided_by: "Gus", decision_reason: "Call first" }), blockRequest({ id: "b2" })] },
    interactions: [
      { id: 1, kind: "collection", body: "Friday", author: "Mia", created_at: AT, follow_up_on: "2026-01-12", follow_up_done_at: null, promised_cents: 80_00 },
      { id: 2, kind: "call", body: "Hi", author: "Mia", created_at: AT, follow_up_on: "2026-01-11", follow_up_done_at: AT, promised_cents: null },
      { id: 3, kind: "note", body: "Note", author: "Mia", created_at: AT, follow_up_on: null, follow_up_done_at: null, promised_cents: null },
    ],
    loans: [
      staffLoan({ status: "active", manager: "Mia", installments_paid: 1, next_due_on: "2026-02-10", overdue_cents: 42_24 }),
      staffLoan({ id: "l2", status: "active" }), staffLoan({ id: "l3", status: "declined", decision_reason: "No" }), staffLoan({ id: "l4", status: "pending_approval" }),
    ],
    can: { unblock_access: true, change_limits: true },
  });
  for (const text of [/Business · Retail/, "Bank account blocked by debt", "40 days late", /1 of 10 paid/, "$42.24 overdue", /Promised \$80\.00 on/, /Follow up on.*done/, /Call first/]) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Approve the loan of $400.00 to Ana Client" })).toBeTruthy();
});

test("approves within the authority, proposes above it, and declines with a reason", async () => {
  const application = { id: "a", due_day: 10, created_at: AT, escalation: null };
  await show({ application, can: { decide_application: true } });
  rails({ "POST /portfolio/clients/7/application/approval": profile() });
  await click("Approve the card and overdraft of Ana Client");
  expect(window.confirm).toHaveBeenCalledWith("Approve the card and overdraft of Ana Client?");
  expect(await screen.findByText(/The client can use the card now/)).toBeTruthy();
  expect(sent("POST", "/portfolio/clients/7/application/approval")).toEqual([{ card_limit_cents: 1_000_00, overdraft_limit_cents: 0, reason: "" }]);

  const escalation = { by: "Mia", at: AT, reason: "Good client", card_limit_cents: 5_000_00, overdraft_limit_cents: 1_000_00 };
  rails({ "POST /portfolio/clients/7/application/approval": profile({ application: { ...application, escalation } }), "POST /portfolio/clients/7/application/decline": profile() });
  await click("Approve the card and overdraft of Ana Client");
  expect(await screen.findByText(/sent to the general manager/)).toBeTruthy();
  await userEvent.type(screen.getByLabelText(/Reason \(required to decline/), "Short history");
  await click("Decline the card and overdraft of Ana Client");
  expect(window.confirm).toHaveBeenLastCalledWith("Decline the card and overdraft of Ana Client?");
  expect(await screen.findByText("Request declined.")).toBeTruthy();
  expect(sent("POST", "/portfolio/clients/7/application/decline")).toEqual([{ reason: "Short history" }]);
});

test("shows a proposal waiting for the general manager, with or without a reason", async () => {
  const escalation = { by: "Mia", at: AT, reason: "Good client", card_limit_cents: 5_000_00, overdraft_limit_cents: 1_000_00 };
  const application = { id: "a", due_day: 10, created_at: AT, escalation };
  const { unmount } = await show({ application, can: { decide_application: true, block_access: true }, loans: [staffLoan({ status: "pending_approval" })] });
  expect(screen.getByText(/“Good client”/)).toBeTruthy();
  expect((screen.getByLabelText("Card limit") as HTMLSelectElement).value).toBe("500000");
  expect(screen.getByRole("button", { name: /Approve the loan/ })).toBeTruthy();
  unmount();
  await show({ application: { ...application, escalation: { ...escalation, reason: null } } });
  expect(screen.queryByText(/“Good client”/)).toBeNull();
});

test("anything that isn't a clear yes or no decides nothing", async () => {
  for (const values of [{}, { decision: "maybe" }] as Record<string, string>[]) {
    expect(await decideCreditAction(7, idle, form(values))).toMatchObject({ status: "error" });
    expect(await decideLoanAction("l1", idle, form(values))).toMatchObject({ status: "error" });
  }
});

test("a missing limit is refused, never read as no credit", async () => {
  const refused = { status: "error", error: "Choose both limits." };
  expect(await changeLimitsAction(7, idle, form({ card_limit_cents: "100000", reason: "Risk" }))).toEqual(refused);
  expect(await decideCreditAction(7, idle, form({ decision: "approve", overdraft_limit_cents: "0" }))).toEqual(refused);
});

test("decides a loan", async () => {
  rails({ "POST /portfolio/loans/l1/approval": staffLoan({ status: "offered" }), "POST /portfolio/loans/l1/decline": staffLoan({ status: "declined" }) });
  expect(await decideLoanAction("l1", idle, form({ decision: "approve" }))).toMatchObject({ message: "Approved. The offer is with the client." });
  expect(await decideLoanAction("l1", idle, form({ decision: "decline", reason: "No" }))).toMatchObject({ message: "Loan declined." });
  rails({ "POST /portfolio/loans/l1/approval": staffLoan({ status: "pending_approval" }) });
  expect(await decideLoanAction("l1", idle, form({ decision: "approve" }))).toMatchObject({ message: expect.stringMatching(/general manager/) });
});

test("offers a loan, changes limits, records a contact and asks for a block", async () => {
  await show({ card: { status: "active", limit_cents: 1_000_00, debt_cents: 0, available_cents: 1_000_00, due_day: 10 }, can: { offer_loan: true, change_limits: true, request_access_block: true } });
  rails({ "POST /portfolio/clients/7/loans": staffLoan({ status: "offered" }), "PATCH /portfolio/clients/7/limits": profile(), "POST /portfolio/clients/7/interactions": {}, "POST /portfolio/clients/7/access_block_requests": blockRequest() });

  await userEvent.type(screen.getByLabelText(/Amount/), "400");
  await userEvent.type(screen.getByLabelText("Purpose"), "Trip");
  await click("Send offer");
  expect(await screen.findByText(/Offer sent: 10 x \$42\.24/)).toBeTruthy();

  const limits = screen.getByRole("button", { name: "Change limits" }).closest("form")!;
  await userEvent.type(within(limits).getByLabelText("Reason"), "Risk");
  await click("Change limits");
  expect(await screen.findByText("Limits changed.")).toBeTruthy();

  await userEvent.selectOptions(screen.getByLabelText("Type"), "collection");
  await userEvent.type(screen.getByLabelText(/Amount promised/), "nope");
  await userEvent.type(screen.getByLabelText("What happened"), "Will pay");
  await click("Save");
  expect((await screen.findByRole("alert")).textContent).toMatch(/valid promised amount/);

  await userEvent.type(screen.getByLabelText("Reason", { selector: "#block-reason" }), "Stolen phone");
  await click("Request login block");
  expect(await screen.findByText(/A general manager will decide/)).toBeTruthy();
});

test("records a promise or a plain note, and says when an offer needs approval", async () => {
  rails({ "POST /portfolio/clients/7/interactions": {}, "POST /portfolio/clients/7/loans": staffLoan({ status: "pending_approval" }) });
  await addInteractionAction(7, idle, form({ kind: "collection", body: "x", promised: "80", follow_up_on: "2026-01-12" }));
  await addInteractionAction(7, idle, form({ kind: "note", body: "x" }));
  expect(sent("POST", "/portfolio/clients/7/interactions")).toEqual([{ kind: "collection", body: "x", follow_up_on: "2026-01-12", promised_cents: 80_00 }, { kind: "note", body: "x" }]);
  expect(await offerLoanAction(7, idle, form({ amount: "nope" }))).toMatchObject({ status: "error" });
  expect(await offerLoanAction(7, idle, form({ amount: "15,000", kind: "personal", months: "24", purpose: "x" }))).toMatchObject({ message: expect.stringMatching(/general manager/) });
});

test("starts a contact with someone late as a collection", async () => {
  await show({ overdue: { overdue_cents: 1, days_late: 1, bucket: "1-30", debts: [] } });
  expect((screen.getByLabelText("Type") as HTMLSelectElement).value).toBe("collection");
});

test("someone else's client is a page that doesn't exist", async () => {
  rails({ "GET /portfolio/clients/7": failure(404, "resource_missing") });
  await expect(renderPage(ClientPage(props({ id: "7" })))).rejects.toThrow("notFound");
});

test("the loan fields survive a product the API stops offering", async () => {
  const { rerender } = render(<OfferLoanForm clientId={7} terms={terms} />);
  rerender(<OfferLoanForm clientId={7} terms={{ ...terms, products: [terms.products[1]] }} />);
  expect(screen.getByLabelText(/Months \(6 to 60\)/)).toBeTruthy();
});
