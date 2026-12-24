import { test } from "node:test";
import assert from "node:assert/strict";
import { payerErrorMessage } from "./payment-errors.ts";

test("maps gateway error codes to payer messages", () => {
  assert.equal(payerErrorMessage("insufficient_funds", "x"), "You don't have enough balance or overdraft limit to pay this.");
  assert.equal(payerErrorMessage("test_mode_charge", "x"), "This is a test charge: it can't be paid with real balance.");
});

test("falls back for unknown or missing codes", () => {
  assert.equal(payerErrorMessage("something_new", "fallback"), "fallback");
  assert.equal(payerErrorMessage(undefined, "fallback"), "fallback");
});
