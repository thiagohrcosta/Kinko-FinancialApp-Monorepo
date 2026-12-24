require "rails_helper"

RSpec.describe Credit::ScoreAccount do
  let(:today) { Date.new(2027, 1, 15) }
  let(:customer) { create(:user) }
  let(:account) { customer.primary_account }

  def entry(to, type, cents, at, tx = SecureRandom.uuid)
    to.ledger_entries.create!(entry_type: type, amount_cents: cents, currency: "USD", transaction_id: tx, created_at: at)
  end

  def move(from, to, cents, at)
    tx = SecureRandom.uuid
    entry(from, "debit", cents, at, tx)
    entry(to, "credit", cents, at, tx)
  end

  def score = described_class.new.call(account: account.reload, today: today)

  it "scores an empty new account without errors and suggests nothing" do
    account.update!(created_at: today)
    expect(score).to include(score: 0, suggested_limit_cents: 0, flags: { insufficient_history: true })
  end

  it "gives a steady, solvent two-year customer a high score" do
    account.update!(created_at: today << 25)
    24.times { |i| entry(account, "credit", 5_000_00, (today << i).to_time(:utc)) }
    result = score

    expect(result[:points]).to eq(regular_income: 25, income_level: 18, balance_kept: 20, money_in_vs_out: 15, account_age: 15)
    expect(result[:score]).to eq(93)
    # The score allows $10,000, but the limit never exceeds a month of income.
    expect(result[:suggested_limit_cents]).to eq(5_000_00)
  end

  it "doesn't count money that goes back and forth as income" do
    account.update!(created_at: today << 12)
    friend = create(:user).primary_account
    12.times do |i|
      at = (today << i).to_time(:utc)
      move(account, friend, 5_000_00, at)
      move(friend, account, 5_000_00, at + 1.hour)
    end

    expect(score[:inputs]).to include(average_monthly_income_cents: 0, months_with_income: 0)
  end

  it "lowers the score of a customer who owes money" do
    account.update!(created_at: today << 25, overdraft_limit_cents: 1_000_00)
    entry(account, "debit", 500_00, today.to_time(:utc))
    expect(score[:penalties]).to include(negative_balance: 10)
  end
end
