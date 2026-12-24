import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, day, installmentsText, interestText, lateInvoiceText, ordinal, overdraftText, planLabel, secondsUntil } from "./credit-text.ts";

const plan = {
  installments: 12,
  first_installment_cents: 100_00,
  installment_cents: 100_00,
  total_cents: 1_200_00,
  interest_cents: 0,
  interest_free: true,
};
const terms = {
  monthly_rate_bps: 100,
  late_fee_bps: 200,
  overdraft_free_days: 15,
  block_after_days: 30,
  due_days: [5, 10],
  closes_days_before_due: 7,
  merchant_fee_bps: 500,
};

test("states the installments and that there is no interest", () => {
  assert.equal(planLabel(plan), "12 x $100.00 (interest-free)");
  assert.equal(
    planLabel({ ...plan, installments: 1, first_installment_cents: 1_200_00, installment_cents: 1_200_00 }),
    "1 x $1,200.00 (one payment, no interest)",
  );
});

test("states the total whenever there is interest", () => {
  const withInterest = { ...plan, interest_free: false, total_cents: 1_279_44, interest_cents: 79_44 };
  assert.equal(interestText(withInterest), "with interest: total $1,279.44");
});

test("shows a first installment that carries the cents", () => {
  const uneven = { ...plan, installments: 3, first_installment_cents: 33_34, installment_cents: 33_33, total_cents: 100_00 };
  assert.equal(installmentsText(uneven), "1 x $33.34 + 2 x $33.33");
});

test("the terms use the numbers the API sends", () => {
  assert.match(lateInvoiceText(terms), /2% late fee plus 1% interest a month/);
  assert.match(overdraftText(terms), /first 15 days below zero\. From day 16 it costs 1% a month/);
  assert.match(overdraftText({ ...terms, monthly_rate_bps: 250 }), /costs 2\.5% a month/);
});

test("countdown never goes below zero", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  assert.equal(secondsUntil("2026-12-24T12:01:00Z", now), 60);
  assert.equal(secondsUntil("2026-12-24T11:59:00Z", now), 0);
  assert.equal(secondsUntil(null, now), 0);
  assert.equal(clock(60), "1:00");
  assert.equal(clock(9), "0:09");
});

test("dates and ordinals", () => {
  assert.equal(day("2027-01-10"), "Jan 10, 2027");
  assert.deepEqual([1, 2, 3, 5, 11, 21, 25].map(ordinal), ["1st", "2nd", "3rd", "5th", "11th", "21st", "25th"]);
});
