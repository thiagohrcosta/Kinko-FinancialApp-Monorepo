require "rails_helper"

RSpec.describe "Loans", type: :model do
  let(:client) { create(:user) }

  before { ensure_revenue_account }

  def pay(loan, number, today: Date.current) = Credit::PayLoan.new.installment(loan: loan, number: number, today: today)

  describe Credit::LoanPlan do
    it "splits equal installments to the cent, whatever the terms" do
      [ [ 100_00, 1, 200 ], [ 100_00, 24, 200 ], [ 1_234_56, 7, 200 ], [ 100_000_00, 60, 150 ], [ 1_000_01, 6, 150 ], [ 1_000_00, 3, 0 ] ].each do |principal, months, rate|
        plan = described_class.new(principal_cents: principal, months: months, monthly_rate_bps: rate)
        expect(plan.parts.sum(&:principal_cents)).to eq(principal)
        expect(plan.parts.map(&:principal_cents)).to all(be_positive)
        expect(plan.parts[..-2].map(&:amount_cents).uniq.size).to be <= 1
        expect(plan.parts.last.amount_cents).to be_between(1, plan.installment_cents)
      end
    end

    it "matches the annuity formula: $1,000 in 12 at 2% is $94.56" do
      expect(described_class.new(principal_cents: 1_000_00, months: 12, monthly_rate_bps: 200).installment_cents).to eq(94_56)
    end
  end

  it "moves money only when the client accepts, and the books balance to the end" do
    loan = Credit::Loans.new.request(client: client, kind: "personal", amount_cents: 1_000_00, months: 3, purpose: "Trip")
    expect(LedgerEntry.where(account: client.accounts)).to be_empty
    Credit::Loans.new.approve(loan: loan, staff: create(:user, :general_manager))
    Credit::Loans.new.accept(loan: loan)
    expect([ balance_of(client), loan.outstanding_cents ]).to eq([ 1_000_00, 1_000_00 ])

    fund(client, 100_00)
    revenue = Account.revenue.balance_cents
    (1..3).each { |n| pay(loan, n) }
    expect(loan).to be_paid
    expect(loan.outstanding_cents).to eq(0)
    expect(Account.revenue.balance_cents - revenue).to eq(loan.plan.interest_cents)
    expect(balance_of(client)).to eq(100_00 - loan.plan.interest_cents)
    expect_books_to_balance
  end

  it "charges a repeated payment once, and installments in order" do
    loan = lend(client, 1_000_00)
    2.times { pay(loan, 1) }
    expect(loan.outstanding_cents).to eq(1_000_00 - loan.installments.first.principal_cents)
    expect { pay(loan, 3) }.to raise_error(Credit::PayEarlierInstallmentFirst)
  end

  it "is never paid with the overdraft" do
    give_credit(client, overdraft: 5_000_00)
    loan = lend(client, 1_000_00)
    spend(client, 1_000_00)
    expect { pay(loan, 1) }.to raise_error(Payments::InsufficientFunds)
    expect(balance_of(client)).to eq(0)
    expect(loan.reload.installments.first).not_to be_paid
  end

  it "charges 2% once and 1% a month by the day when late" do
    loan = lend(client, 1_000_00, on: Date.new(2026, 1, 10))
    installment = loan.installments.first
    expect(installment.late_charges(Date.new(2026, 2, 10))).to eq(0)
    fee = Credit::Terms.share(installment.amount_cents, 200)
    expect(installment.late_charges(Date.new(2026, 3, 12))).to eq(fee + installment.principal_cents / 100)
    pay(loan, 1, today: Date.new(2026, 3, 12))
    expect(installment.reload.late_charges_cents).to eq(fee + installment.principal_cents / 100)
    expect_books_to_balance
  end

  it "gives back the interest of months that didn't happen when paid off early" do
    loan = lend(client, 1_000_00)
    fund(client, 100_00)
    first = loan.installments.first
    expect(loan.payoff_cents).to eq(1_000_00 + first.interest_cents)
    Credit::PayLoan.new.pay_off(loan: loan)
    expect(loan).to be_paid
    expect(balance_of(client)).to eq(100_00 - first.interest_cents)
    expect(loan.outstanding_cents).to eq(0)
    expect_books_to_balance
  end

  it "debits automatically on the due date, and retries while there is no money" do
    loan = lend(client, 1_000_00, autopay: true, on: Date.new(2026, 1, 10))
    spend(client, 1_000_00)
    run_day(Date.new(2026, 2, 10))
    expect(loan.reload.installments.first).not_to be_paid
    fund(client, 500_00)
    run_day(Date.new(2026, 2, 11))
    expect(loan.reload.installments.select(&:paid?).map(&:number)).to eq([ 1 ])
    run_day(Date.new(2026, 2, 11))
    expect(loan.reload.installments.count(&:paid?)).to eq(1)
  end

  it "expires offers nobody accepted, and leaves room for a new one" do
    manager = create(:user, :account_manager)
    offer = -> { Credit::Loans.new.offer(manager: manager, client: client, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x") }
    old = offer.call
    expect { offer.call }.to raise_error(Credit::LoanProposalExists)
    travel 8.days
    expect { Credit::Loans.new.accept(loan: old) }.to raise_error(Credit::LoanOfferExpired)
    expect(offer.call).to be_offered
    expect(old.reload).to be_expired
  end

  it "isn't available to a blocked bank account" do
    client.primary_account.block!("debt")
    expect { Credit::Loans.new.request(client: client, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x") }.to raise_error(Payments::AccountBlocked)
  end

  it "doesn't count as income in the credit score" do
    lend(client, 5_000_00)
    score = Credit::ScoreAccount.new.call(account: client.primary_account)
    expect(score.dig(:inputs, :average_monthly_income_cents)).to eq(0)
  end

  it "refuses terms outside the product" do
    [ [ "personal", 99_99, 12 ], [ "personal", 1_000_00, 25 ], [ "financing", 1_000_00, 5 ], [ "gift", 1_000_00, 12 ], [ "personal", "10.5", 12 ] ].each do |kind, cents, months|
      expect { Credit::LoanTerms.parse!(kind: kind, amount_cents: cents, months: months) }.to raise_error(Payments::InvalidParams)
    end
  end
end
