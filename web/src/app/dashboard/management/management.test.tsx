import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { failure, rails, sent } from "../../../../test/api";
import { AT, bank, blockRequest, clientRow, manager, staffLoan } from "../../../../test/data";
import { props, renderPage } from "../../../../test/render";
import { assignAction, blockAction, decideBlockAction } from "./actions";
import ActivityPage from "./activity/page";
import ApprovalsPage from "./approvals/page";
import ClientsPage from "./clients/page";
import { BlockAccessForm, DismissForm } from "./forms";
import { ManagerTable } from "./manager-table";
import ManagementPage from "./page";
import TeamPage from "./team/page";

const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const idle = { status: "idle" } as const;

test("a healthy bank adds up and has nothing to flag", async () => {
  rails({ "GET /management/overview?days=30": bank() });
  await renderPage(ManagementPage(props()));
  expect(screen.getByText("Adds up to zero")).toBeTruthy();
  expect(screen.getByText("Nothing stands out today.")).toBeTruthy();
  expect(screen.getByRole("img", { name: "February 2025: $1" })).toBeTruthy();
});

test("one cent out of place is never rounded away", async () => {
  rails({ "GET /management/overview?days=30": bank(1) });
  await renderPage(ManagementPage(props()));
  expect(screen.getByText(/Off by/).textContent).toBe("Off by $0.01");
  expect(screen.getByText(/The ledger doesn't add up: \$0\.01/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Open" }).getAttribute("href")).toBe("/dashboard/management/approvals");
});

test("low lending is an opportunity", async () => {
  const quiet = bank();
  quiet.money.loan_to_deposit_bps = 1_000;
  rails({ "GET /management/overview?days=30": quiet });
  await renderPage(ManagementPage(props()));
  expect(screen.getByText("Opportunity")).toBeTruthy();
});

test("ranks managers by contracts, then by money lent", async () => {
  await renderPage(<ManagerTable days={30} managers={[manager({ id: 1, name: "Idle", contracts: 0, last_contract_at: null, access_blocked: true, overdue_cents: 1_00 }), manager({ id: 2, name: "Small", loan_volume_cents: 1 }), manager({ id: 3, name: "Big" })]} />);
  expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Big", "Small", "Idle"]);
  expect(screen.getByText("Not closing")).toBeTruthy();
  await renderPage(<ManagerTable days={30} managers={[]} />);
  expect(screen.getByText("No account managers yet.")).toBeTruthy();
});

test("each approval says what is being approved", async () => {
  rails({
    "GET /management/approvals": {
      applications: [
        { id: "a1", client: { id: 7, name: "Ana Client", employee: false }, created_at: AT, proposed_by: "Mia", card_limit_cents: 10_000_00, overdraft_limit_cents: 0, reason: "Salary here" },
        { id: "a2", client: { id: 8, name: "Eve Employee", employee: true }, created_at: AT, proposed_by: null, card_limit_cents: null, overdraft_limit_cents: null, reason: null },
      ],
      loans: [staffLoan({ manager: "Mia", status: "pending_approval" }), staffLoan({ id: "l2", client: { id: 8, name: "Bo" } })],
      block_requests: [blockRequest()],
    },
    "POST /portfolio/loans/l2/approval": staffLoan({ status: "offered" }),
    "POST /management/access_block_requests/b1/approval": blockRequest({ status: "approved" }),
  });
  await renderPage(ApprovalsPage());
  expect(screen.getByRole("link", { name: "Eve Employee" }).getAttribute("href")).toBe("/dashboard/admin/applications/a2");
  await click("Approve the loan of $400.00 to Bo");
  expect(window.confirm).toHaveBeenLastCalledWith("Approve the loan of $400.00 to Bo?");
  expect(await screen.findByText(/Approved\. The offer/)).toBeTruthy();
  expect(sent("POST", "/portfolio/loans/l2/approval")).toHaveLength(1);
  await click("Block the login of Ana Client");
  expect(window.confirm).toHaveBeenLastCalledWith("Block the login of Ana Client? Open sessions end now.");
  expect(await screen.findByText("Ana Client can't log in anymore.")).toBeTruthy();
});

test("nothing to approve", async () => {
  rails({ "GET /management/approvals": { applications: [], loans: [], block_requests: [] } });
  await renderPage(ApprovalsPage());
  expect(screen.getAllByText("None waiting.")).toHaveLength(3);
});

test("a block needs a clear answer, and a refusal its reason", async () => {
  const data = new FormData();
  expect(await decideBlockAction("b1", idle, data)).toMatchObject({ status: "error" });
  data.set("decision", "decline");
  data.set("reason", "Call first");
  rails({ "POST /management/access_block_requests/b1/rejection": blockRequest() });
  expect(await decideBlockAction("b1", idle, data)).toMatchObject({ message: "Request rejected." });
  expect(sent("POST", "/management/access_block_requests/b1/rejection")).toEqual([{ reason: "Call first" }]);
});

test("assigns the selected clients, or takes their manager away", async () => {
  rails({
    "GET /management/staff?days=30": { days: 30, managers: [manager()], others: [] },
    "GET /portfolio/clients?filter=all&page=1&manager_id=3": { data: [clientRow({ manager: { id: 3, name: "Mia Manager" } }), clientRow({ id: 8, name: "Bo" })], page: 1, per_page: 25, total: 2 },
    "POST /management/assignments": { assigned: 1 },
  });
  await renderPage(ClientsPage(props({}, { manager_id: "3" })));
  expect(screen.getByRole("link", { name: "Show everyone" })).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText(/Account manager for/), "3");
  await click("Assign selected");
  expect((await screen.findByRole("alert")).textContent).toBe("Select at least one client.");
  await userEvent.click(screen.getByLabelText("Select Bo"));
  await click("Assign selected");
  expect(window.confirm).toHaveBeenLastCalledWith("Assign 1 client to Mia Manager?");
  expect(await screen.findByText("1 client assigned.")).toBeTruthy();

  // Nobody stays selected: the next assignment only moves who is ticked for it.
  await waitFor(() => expect((screen.getByLabelText("Select Bo") as HTMLInputElement).checked).toBe(false));
  await userEvent.click(screen.getByLabelText("Select Ana Client"));
  await userEvent.click(screen.getByLabelText("Select Bo"));
  await userEvent.selectOptions(screen.getByLabelText(/Account manager for/), "none");
  await click("Assign selected");
  expect(window.confirm).toHaveBeenLastCalledWith("Leave 2 clients without a manager?");
  expect(await screen.findByText("1 client without a manager now.")).toBeTruthy();
  expect(sent("POST", "/management/assignments")).toEqual([{ client_ids: [8], manager_id: 3 }, { client_ids: [7, 8], manager_id: null }]);
  const data = new FormData();
  data.set("client_ids", "8");
  expect(await assignAction(idle, data)).toMatchObject({ error: "Choose an account manager." });
});

test("every client of the bank, without a manager selected", async () => {
  rails({ "GET /management/staff?days=30": { managers: [] }, "GET /portfolio/clients?filter=all&page=1": { data: [], page: 1, per_page: 25, total: 0 } });
  await renderPage(ClientsPage(props()));
  expect(screen.queryByRole("link", { name: "Show everyone" })).toBeNull();
});

test("hires by email, and dismisses by name", async () => {
  rails({
    "GET /management/staff?days=30": { days: 30, managers: [manager()], others: [{ id: 1, name: "Gus", email: "gus@kinko.test", role: "general_manager", access_blocked: false }, { id: 2, name: "Ro", email: "ro@kinko.test", role: "robot", access_blocked: false }] },
    "POST /management/staff": failure(404, "resource_missing"),
    "DELETE /management/staff/3": { id: 3, name: "Mia Manager" },
  });
  await renderPage(TeamPage(props()));
  expect(screen.getByText("robot")).toBeTruthy();
  await userEvent.type(screen.getByLabelText(/Email of their/), "new@kinko.test");
  await click("Make account manager");
  expect((await screen.findByRole("alert")).textContent).toMatch(/No Kinko user has this email/);
  rails({ "POST /management/staff": { id: 9, name: "New Hire" } });
  await click("Make account manager");
  expect(await screen.findByText(/New Hire is now an account manager/)).toBeTruthy();
  await click("Dismiss Mia Manager");
  expect(window.confirm).toHaveBeenLastCalledWith("Remove Mia Manager as account manager? 2 clients will be left without one.");
  expect(await screen.findByText(/no longer works as account manager/)).toBeTruthy();
});

test("a manager without clients leaves nobody behind", async () => {
  rails({ "DELETE /management/staff/3": { id: 3, name: "Mia" } });
  await renderPage(<DismissForm id={3} name="Mia" clients={0} />);
  await click("Dismiss Mia");
  expect(window.confirm).toHaveBeenCalledWith("Remove Mia as account manager?");
});

test("the activity log, its filters and the blocked logins", async () => {
  const event = { id: 5, at: AT, actor: "Mia", action: "client.view", about: { id: 7, name: "Ana Client", client: true }, reason: null };
  rails({
    "GET /management/access_blocks": { data: [{ id: 7, name: "Ana Client", role: "customer", blocked: true, blocked_at: AT, reason: "Stolen" }] },
    "GET /management/activity?views=true&before=9": { data: [event, { ...event, id: 4, about: { id: 3, name: "Mia Manager", client: false }, reason: "New here" }, { ...event, id: 3, about: null }], next_before: 3 },
    "DELETE /management/access_blocks/7": { id: 7, name: "Ana Client" },
  });
  await renderPage(ActivityPage(props({}, { views: "true", before: "9" })));
  expect(screen.getByRole("link", { name: "Older" }).getAttribute("href")).toBe("/dashboard/management/activity?views=true&before=3");
  expect(screen.getByText(/“New here”/).textContent).toMatch(/Jan 10, 2026, 11:30 PM UTC/);
  await userEvent.type(screen.getByLabelText("Reason"), "Confirmed");
  await click("Unblock login");
  expect(await screen.findByText("Ana Client can log in again.")).toBeTruthy();
});

test("an empty log, and more changes to read", async () => {
  rails({ "GET /management/access_blocks": { data: [] }, "GET /management/activity?views=false": { data: [], next_before: 2 } });
  await renderPage(ActivityPage(props()));
  expect(screen.getByText("Nobody is blocked.")).toBeTruthy();
  expect(screen.getByText("Nothing yet.")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Older" }).getAttribute("href")).toBe("/dashboard/management/activity?before=2");
});

test("blocks a login directly", async () => {
  rails({ "POST /management/access_blocks": { id: 7, name: "Ana Client" } });
  const data = new FormData();
  data.set("reason", "Stolen");
  expect(await blockAction(7, idle, data)).toMatchObject({ message: "Ana Client can't log in anymore." });
  await renderPage(<BlockAccessForm userId={7} />);
  expect(screen.getByRole("button", { name: "Block login" })).toBeTruthy();
});
