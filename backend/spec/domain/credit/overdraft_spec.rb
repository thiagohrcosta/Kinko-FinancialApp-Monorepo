require "rails_helper"

RSpec.describe "Overdraft" do
  let(:customer) { create(:user) }
  let(:account) { customer.primary_account }
  let(:day1) { Date.new(2027, 1, 1) }

  before do
    ensure_revenue_account
    account.update!(overdraft_limit_cents: 5_000_00)
  end

  def go_negative(cents)
    travel_to(day1.to_time(:utc) + 12.hours) { spend(customer, cents) }
  end

  it "covers exactly up to the limit, and nobody else can go negative" do
    expect { go_negative(5_000_01) }.to raise_error(Accounts::InsufficientFunds)
    go_negative(5_000_00)
    expect(balance_of(customer)).to eq(-5_000_00)
    expect { spend(create(:user), 1) }.to raise_error(Accounts::InsufficientFunds)
  end

  it "is free for 15 days and charges from day 16, not retroactively" do
    go_negative(3_000_00)
    run_days(day1..day1 + 15) # day 16 has started, 15 days are finished
    expect(balance_of(customer)).to eq(-3_000_00)

    run_day(day1 + 16) # day 16 is finished: 3000 * 1% / 30 = $1.00
    expect(balance_of(customer)).to eq(-3_001_00)
    expect(account.ledger_entries.last.description).to eq("Overdraft interest for Jan 16")
    expect_books_to_balance
  end

  it "carries fractions of a cent, so small debts are charged exactly" do
    go_negative(10_00) # a third of a cent a day
    run_days(day1..day1 + 18)
    expect(balance_of(customer)).to eq(-10_01)
    expect(CreditInterestAccrual.order(:accrued_on).pluck(:interest_cents)).to eq([ 0, 0, 1 ])
  end

  it "gives the same result every hour, or after downtime" do
    go_negative(3_000_00)
    run_day(day1 + 20)
    2.times { run_day(day1 + 20) }

    # Days 16 to 20, compounding by the day: 100.00, 100.03, 100.06, 100.10, 100.13 cents.
    expect(CreditInterestAccrual.count).to eq(5)
    expect(CreditInterestAccrual.sum(:interest_cents)).to eq(5_00)
    expect(CreditInterestAccrual.order(:accrued_on).pluck(:base_cents)).to eq([ 3_000_00, 3_001_00, 3_002_00, 3_003_00, 3_004_00 ])
  end

  it "starts the 15 days again after the balance returns to zero" do
    go_negative(100_00)
    travel_to(Time.utc(2027, 1, 10, 9)) { deposit(customer, 100_00) }
    travel_to(Time.utc(2027, 1, 10, 10)) { spend(customer, 100_00) }
    run_days(day1..Date.new(2027, 1, 25))
    expect(CreditInterestAccrual.count).to eq(0)
  end

  it "blocks after 30 days, and a deposit that covers the debt releases it" do
    go_negative(1_000_00)
    run_days(day1..day1 + 29)
    expect(account.reload).not_to be_blocked
    run_day(day1 + 30)
    expect(account.reload).to be_blocked_by_debt

    owed = -balance_of(customer)
    travel_to(Time.utc(2027, 2, 1)) { deposit(customer, owed - 1) }
    expect(account.reload).to be_blocked
    travel_to(Time.utc(2027, 2, 1)) { deposit(customer, 500_01) }
    expect(account.reload).not_to be_blocked
    expect(balance_of(customer)).to eq(500_00)
  end

  it "blocks when interest takes the debt past the limit, not when a purchase uses it all" do
    go_negative(5_000_00)
    run_days(day1..day1 + 15)
    expect(account.reload).not_to be_blocked
    run_day(day1 + 16)
    expect(account.reload).to be_blocked
  end

  it "never lifts a block set by a person" do
    account.block!("admin")
    deposit(customer, 100_00)
    expect(account.reload).to be_blocked
  end
end
