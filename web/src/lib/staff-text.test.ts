import assert from "node:assert/strict";
import { test } from "vitest";
import { actionText, bankInsights, compactDollars, dollars, homeFor, plural, ratio, type BankFigures } from "./staff-text.ts";

const healthy: BankFigures = {
  days: 30,
  money: { ledger_difference_cents: 0, loan_to_deposit_bps: 6_000 },
  risk: { overdue_bps: 100, overdue_cents: 1_000, top10_deposits_bps: 2_000, aging: [{ bucket: "90+", amount_cents: 0 }] },
  people: { clients: 100, clients_without_manager: 0 },
  managers: [{ name: "Ana", clients: 10, contracts: 2 }],
  pending: { applications: 0, loans: 0, block_requests: 0 },
};

test("a healthy bank has nothing to flag", () => {
  assert.deepEqual(bankInsights(healthy), []);
});

test("an unbalanced ledger always comes first", () => {
  const [first] = bankInsights({
    ...healthy,
    money: { ledger_difference_cents: 500, loan_to_deposit_bps: 9_500 },
    risk: { ...healthy.risk, aging: [{ bucket: "90+", amount_cents: 10_000 }] },
  });
  assert.match(first.text, /ledger doesn't add up/);
  assert.equal(first.tone, "bad");
});

test("names the managers who closed nothing", () => {
  const [idle] = bankInsights({ ...healthy, managers: [...healthy.managers, { name: "Carla", clients: 3, contracts: 0 }] });
  assert.equal(idle.text, "No contracts in 30 days: Carla.");
});

test("counts every decision waiting", () => {
  const [one] = bankInsights({ ...healthy, pending: { applications: 0, loans: 1, block_requests: 0 } });
  assert.equal(one.text, "1 decision waits for you.");
  const [three] = bankInsights({ ...healthy, pending: { applications: 1, loans: 1, block_requests: 1 } });
  assert.equal(three.text, "3 decisions wait for you.");
});

test("lending: too much and too little are different messages", () => {
  const at = (bps: number | null) => bankInsights({ ...healthy, money: { ledger_difference_cents: 0, loan_to_deposit_bps: bps } }).map((i) => i.tone);
  assert.deepEqual([at(9_000), at(2_999), at(null)], [["warning"], ["info"], []]);
});

test("each role starts in its own place", () => {
  assert.equal(homeFor("general_manager"), "/dashboard/management");
  assert.equal(homeFor("account_manager"), "/dashboard/portfolio");
  assert.equal(homeFor("customer"), "/dashboard");
  assert.equal(homeFor(undefined), "/dashboard");
});

test("formats", () => {
  assert.equal(dollars(123_456), "$1,235");
  assert.deepEqual([28_010, 7_513_948_800].map(compactDollars), ["$280", "$75.1M"]);
  assert.equal(ratio(458), "4.6%");
  assert.equal(ratio(null), "—");
  assert.equal(plural(1, "client"), "1 client");
  assert.equal(plural(1_200, "client"), "1,200 clients");
  assert.equal(actionText("access.blocked"), "blocked the login");
  assert.equal(actionText("something.new_thing"), "something new thing");
});

test("warns about concentration, too much lending and clients without a manager", () => {
  const texts = bankInsights({
    ...healthy,
    money: { ledger_difference_cents: 0, loan_to_deposit_bps: 9_500 },
    risk: { overdue_bps: 600, overdue_cents: 60_000, top10_deposits_bps: 6_000, aging: [] },
    people: { clients: 100, clients_without_manager: 2 },
  }).map((i) => i.text);
  assert.deepEqual(texts, [
    "6.0% of the credit is overdue ($600).",
    "The ten largest clients hold 60.0% of the deposits: losing one would be felt.",
    "Credit is 95.0% of the deposits: little is left for withdrawals.",
    "2 clients without an account manager.",
  ]);
});

test("a bank that lent nothing has no ratio to judge", () => {
  assert.deepEqual(bankInsights({ ...healthy, money: { ledger_difference_cents: 0, loan_to_deposit_bps: null }, risk: { ...healthy.risk, overdue_bps: null } }), []);
});
