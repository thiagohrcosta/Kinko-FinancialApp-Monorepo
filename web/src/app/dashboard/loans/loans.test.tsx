import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { refresh } from "next/cache";
import { expect, test, vi } from "vitest";
import { failure, rails, sent } from "../../../../test/api";
import { installment, loan, terms } from "../../../../test/data";
import { props, renderPage } from "../../../../test/render";
import { requestLoanAction } from "./actions";
import LoanPage from "./[id]/page";
import LoansPage from "./page";

const show = (over = {}) => {
  rails({ "GET /loans/l1": { schedule: null, terms, balance_cents: 500_00, ...loan(), ...over } });
  return renderPage(LoanPage(props({ id: "l1" })));
};
const row = (label: string) => screen.getByText(label, { selector: "dt" }).nextSibling?.textContent;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

test("lists the loans in the customer's words, and says why one was declined", async () => {
  rails({
    "GET /loans": {
      terms,
      balance_cents: 0,
      data: [loan({ id: "a" }), loan({ id: "b", status: "refused" }), loan({ id: "c", status: "declined", reason: "Short history" }), loan({ id: "d", status: "active" })],
    },
  });
  await renderPage(LoansPage());
  for (const text of ["Your answer needed", "You said no", "“Short history”", "Active"]) expect(screen.getByText(text)).toBeTruthy();
  expect(screen.getByText(/already have a request or an offer/)).toBeTruthy();
  expect(screen.getByText(/Personal loan: 1% a month, up to 24 months/)).toBeTruthy();
});

test("asks for a loan with the limits of the chosen product", async () => {
  rails({ "GET /loans": { terms, balance_cents: 0, data: [] }, "POST /loans": loan({ status: "requested" }) });
  await renderPage(LoansPage());
  expect(screen.getByText("You have no loans.")).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Product"), "financing");
  await userEvent.type(screen.getByLabelText(/Amount \(\$1,000\.00/), "abc");
  await userEvent.type(screen.getByLabelText("What it pays for"), "Van");
  await click("Ask for this loan");
  expect((await screen.findByRole("alert")).textContent).toMatch(/valid amount/);

  rails({ "POST /loans": failure(422, "parameter_invalid", "amount_cents must be between 100000 and 10000000") });
  await userEvent.clear(screen.getByLabelText(/Amount/));
  await userEvent.type(screen.getByLabelText(/Amount/), "50");
  await click("Ask for this loan");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Check the amount and the months: they must be inside the limits shown."));

  rails({ "POST /loans": loan({ status: "requested" }) });
  await userEvent.clear(screen.getByLabelText(/Amount/));
  await userEvent.type(screen.getByLabelText(/Amount/), "2,500.00");
  await click("Ask for this loan");
  expect(await screen.findByText(/Request sent/)).toBeTruthy();
  expect(sent("POST", "/loans").slice(1)).toEqual([{ kind: "financing", amount_cents: 2_500_00, months: 12, purpose: "Van" }]);
});

test("shows every cost of an offer, and what it pays before the customer can use it", async () => {
  await show({ schedule: [{ number: 1, due_on: "2026-02-10", principal_cents: 38_24, interest_cents: 4_00, amount_cents: 42_24 }], settles_first_cents: 150_00 });
  expect(row("Loan")).toBe("$400.00");
  expect(row("Pays first what is overdue or below zero")).toBe("$150.00");
  expect(row("Left for you to use")).toBe("$250.00");
  expect(row("Interest")).toBe("1% a month · $22.33");
  expect(row("Total to pay")).toBe("$422.33");
  expect(row("If an installment is late")).toBe("2% once, plus 1% a month by the day");
  expect(screen.getByText("This offer is valid until Jan 17, 2026, 11:30 PM UTC.")).toBeTruthy();
  expect(screen.getByText("Installments, if you accept today")).toBeTruthy();
});

test("accepts only after the terms, refreshes the page and says what happened", async () => {
  rails({ "POST /loans/l1/acceptance": loan({ status: "active", autopay: true }) });
  await show({ settles_first_cents: 150_00 });
  vi.mocked(refresh).mockClear();
  const form = screen.getByRole("button", { name: /Accept this loan/ }).closest("form")!;
  form.noValidate = true;
  await click(/Accept this loan: \$400\.00/);
  expect((await screen.findByRole("alert")).textContent).toMatch(/Read and accept/);
  expect(refresh).not.toHaveBeenCalled();
  await userEvent.click(within(form).getByLabelText(/I read the installments/));
  await click(/Accept this loan/);
  const done = "Loan paid out: $400.00. Anything overdue or below zero was paid from it first.";
  expect((await screen.findByText(done)).closest("[role=status]")).toBeTruthy();
  expect(sent("POST", "/loans/l1/acceptance")).toEqual([{ autopay: true }]);
  expect(refresh).toHaveBeenCalledTimes(1);
  await click("Dismiss");
  expect(screen.queryByText(done)).toBeNull();
});

test("does nothing when the customer changes their mind at the question", async () => {
  await show();
  vi.mocked(window.confirm).mockReturnValue(false);
  await click("Refuse this offer");
  expect(window.confirm).toHaveBeenCalledWith("Refuse this offer?");
  expect(sent("POST", "/loans/l1/refusal")).toEqual([]);
});

test("cancels a request", async () => {
  rails({ "POST /loans/l1/refusal": loan({ status: "refused" }) });
  await show({ status: "requested" });
  await click("Cancel my request");
  expect(await screen.findByText("You said no. Nothing was charged.")).toBeTruthy();
});

test.each([
  ["declined", { reason: "Short history" }, "Short history"],
  ["refused", {}, "You said no"],
  ["expired", {}, "Expired"],
])("a %s loan has no schedule and nothing to accept", async (status, over, text) => {
  await show({ status, ...over });
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

const active = { status: "active", outstanding_cents: 380_00, payoff_cents: 384_00 };

test("pays the amount on the screen, and names the installment", async () => {
  rails({ "POST /loans/l1/installments/2/payment": loan({ status: "active" }) });
  await show({ ...active, installments: [installment(1, { status: "paid", paid_cents: 42_24 }), installment(2, { status: "overdue", late_charges_cents: 1_00 }), installment(3)] });
  expect(row("Principal left")).toBe("$380.00");
  expect(screen.getByText("$1.00 late charges")).toBeTruthy();
  await click("Pay installment 2: $43.24");
  expect(window.confirm).toHaveBeenCalledWith("Pay installment 2, $43.24, from your account?");
  expect(await screen.findByText("Installment 2 is paid: $43.24.")).toBeTruthy();
  expect(sent("POST", "/loans/l1/installments/2/payment")).toEqual([{ expected_cents: 43_24 }]);
});

test("pays off, and explains when the amount changed or the money is short", async () => {
  await show({ ...active, installments: [installment(1), installment(2)] });
  rails({ "POST /loans/l1/payoff": failure(409, "loan_amount_changed", "The amount changed since you opened this page.") });
  await click("Pay everything: $384.00");
  expect((await screen.findByRole("alert")).textContent).toMatch(/amount changed/);
  rails({ "POST /loans/l1/payoff": failure(422, "insufficient_funds") });
  await click("Pay everything: $384.00");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/never paid with the overdraft/));
  rails({ "POST /loans/l1/payoff": loan({ status: "paid" }) });
  await click("Pay everything: $384.00");
  expect(await screen.findByText("Your loan is paid off.")).toBeTruthy();
  expect(sent("POST", "/loans/l1/payoff")).toEqual(Array(3).fill({ expected_cents: 384_00 }));
});

test("offers no pay-off for the last installment, and turns the automatic debit on and off", async () => {
  await show({ ...active, installments: [installment(1)] });
  expect(screen.queryByRole("button", { name: /Pay everything/ })).toBeNull();
  rails({ "PATCH /loans/l1": loan({ autopay: true }) });
  await userEvent.click(screen.getByLabelText(/Debit each installment/));
  await click("Save");
  expect(await screen.findByText("Automatic debit is on.")).toBeTruthy();
  rails({ "PATCH /loans/l1": loan({ autopay: false }) });
  await userEvent.click(screen.getByLabelText(/Debit each installment/));
  await click("Save");
  expect(await screen.findByText("Automatic debit is off.")).toBeTruthy();
  expect(sent("PATCH", "/loans/l1")).toEqual([{ autopay: true }, { autopay: false }]);
});

test("someone else's loan is a page that doesn't exist; any other failure is not hidden", async () => {
  rails({ "GET /loans/l1": failure(404, "resource_missing") });
  await expect(renderPage(LoanPage(props({ id: "l1" })))).rejects.toThrow("notFound");
  rails({ "GET /loans/l1": failure(500, "x", "boom") });
  await expect(renderPage(LoanPage(props({ id: "l1" })))).rejects.toThrow("boom");
});

test("a server failure is logged and explained without details", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  rails({ "POST /loans": failure(500, "x", "PG::ConnectionBad") });
  const form = new FormData();
  form.set("amount", "100");
  expect(await requestLoanAction({ status: "idle" }, form)).toEqual({ status: "error", error: "We couldn't save it. Please try again." });
  expect(console.error).toHaveBeenCalled();
});
