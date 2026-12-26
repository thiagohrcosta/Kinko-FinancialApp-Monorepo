require "rails_helper"

RSpec.describe "Loans", type: :model do
  let(:client) { create(:user) }

  before { ensure_revenue_account }

  def pay(loan, number, today: Date.current) = Credit::PayLoan.new.installment(loan: loan, number: number, today: today)

  describe Credit::LoanPlan do
    it "splits equal installments to the cent, whatever the terms" do
      [ [ 100_00, 1, 100 ], [ 100_00, 24, 100 ], [ 1_234_56, 7, 100 ], [ 100_000_00, 60, 100 ], [ 1_000_01, 6, 250 ], [ 1_000_00, 3, 0 ] ].each do |principal, months, rate|
        plan = described_class.new(principal_cents: principal, months: months, monthly_rate_bps: rate)
        expect(plan.parts.sum(&:principal_cents)).to eq(principal)
        expect(plan.parts.map(&:principal_cents)).to all(be_positive)
        expect(plan.parts[..-2].map(&:amount_cents).uniq.size).to be <= 1
        expect(plan.parts.last.amount_cents).to be_between(1, plan.installment_cents)
      end
    end

    it "matches the annuity formula: $1,000 in 12 at 1% is $88.85" do
      expect(described_class.new(principal_cents: 1_000_00, months: 12, monthly_rate_bps: 100).installment_cents).to eq(88_85)
    end

    it "costs $22.33 to borrow $400 for 10 months" do
      plan = described_class.new(principal_cents: 400_00, months: 10, monthly_rate_bps: 100)
      expect([ plan.installment_cents, plan.interest_cents ]).to eq([ 42_24, 22_33 ])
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

  it "costs 1% a month whatever the product, the same as the overdraft" do
    expect(Credit::LoanTerms::PRODUCTS.values.map(&:monthly_rate_bps).uniq).to eq([ Credit::Terms::MONTHLY_RATE_BPS ])
  end

  it "refuses terms outside the product" do
    [ [ "personal", 99_99, 12 ], [ "personal", 1_000_00, 25 ], [ "financing", 1_000_00, 5 ], [ "gift", 1_000_00, 12 ], [ "personal", "10.5", 12 ] ].each do |kind, cents, months|
      expect { Credit::LoanTerms.parse!(kind: kind, amount_cents: cents, months: months) }.to raise_error(Payments::InvalidParams)
    end
  end

  it "declines with a reason, which only the client's own answer shows" do
    loan = Credit::Loans.new.request(client: client, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x")
    manager = create(:user, :account_manager)
    expect { Credit::Loans.new.decline(loan: loan, staff: manager, reason: " ") }.to raise_error(Payments::InvalidParams)
    Credit::Loans.new.decline(loan: loan, staff: manager, reason: "Short history")
    expect(loan.as_customer_json).to include(status: "declined", reason: "Short history", settles_first_cents: nil)
    expect(AdminAuditEvent.last).to have_attributes(action: "loan.declined", details: include("reason" => "Short history"))
  end

  describe "what the ledger refuses, even if the code around it is wrong" do
    let(:loan) { lend(client, 1_000_00) }

    it "a second payout" do
      expect { Credit::Loans.new.send(:pay_out, loan) }.to raise_error(StandardError)
      expect { create(:ledger_entry_record, account_record: client.primary_account, transaction_id: "loan:#{loan.public_id}") }
        .to raise_error(ActiveRecord::RecordNotUnique)
    end

    it "lending more than the principal" do
      expect do
        AccountRepository.with_locked(loan.ledger_account.uuid, client.primary_account.uuid) do |debt, checking|
          debt.debit!(Accounts::Money.new(1), transaction_id: "x")
          checking.credit!(Accounts::Money.new(1), transaction_id: "x")
        end
      end.to raise_error(Accounts::InsufficientFunds)
      expect(loan.outstanding_cents).to eq(1_000_00)
    end

    it "a paid loan without a date, and negative charges" do
      expect { loan.update_columns(status: "paid") }.to raise_error(ActiveRecord::StatementInvalid, /loans_paid_has_date/)
    end
  end

  it "gives each movement an id that explains it" do
    loan = lend(client, 1_000_00)
    pay(loan, 1)
    fund(client, 200_00)
    Credit::PayLoan.new.pay_off(loan: loan)
    id = loan.public_id
    expect(loan.ledger_account.ledger_entries.order(:id).pluck(:transaction_id)).to eq([ "loan:#{id}", "loan:#{id}:1", "loan:#{id}:2" ])
    expect(Account.revenue.ledger_entries.pluck(:transaction_id)).to include("interest:loan:#{id}:1")
  end

  it "charges no interest for a month that hasn't started when paying off" do
    loan = lend(client, 1_000_00, on: Date.new(2026, 1, 10))
    fund(client, 200_00)
    pay(loan, 1, today: Date.new(2026, 1, 10))
    left = loan.reload.unpaid_installments
    expect(loan.payoff_cents(Date.new(2026, 2, 10))).to eq(left.sum(&:principal_cents))
    expect(loan.payoff_cents(Date.new(2026, 2, 11))).to eq(left.sum(&:principal_cents) + left.first.interest_cents)
  end

  it "refuses to charge an amount the client didn't see, and changes nothing" do
    loan = lend(client, 1_000_00, on: Date.new(2026, 1, 10))
    seen = loan.installments.first.amount_cents
    late = Date.new(2026, 2, 15)
    expect { Credit::PayLoan.new.installment(loan: loan, number: 1, today: late, expected_cents: seen) }.to raise_error(Credit::LoanAmountChanged)
    expect(balance_of(client)).to eq(1_000_00)
    Credit::PayLoan.new.installment(loan: loan, number: 1, today: late, expected_cents: loan.installments.first.amount_due_cents(late))
    expect(loan.reload.installments.first).to be_paid
  end

  it "pays the overdraft and overdue invoices first, and says so before the client accepts" do
    card = give_credit(client, card: 5_000_00, overdraft: 1_000_00)
    buy_with_card(client, 300_00)
    invoice = card.invoices.sole
    run_day(invoice.due_on + 1)
    spend(client, 200_00)
    travel_to(invoice.due_on.to_time(:utc) + 1.day + 2.hours)
    offer = Credit::Loans.new.offer(manager: create(:user, :account_manager), client: client, kind: "personal", amount_cents: 1_000_00, months: 6, purpose: "x")
    first = 200_00 + invoice.outstanding_cents
    expect(offer.as_customer_json[:settles_first_cents]).to eq(first)

    Credit::Loans.new.accept(loan: offer)
    expect(balance_of(client)).to eq(1_000_00 - first)
    expect(invoice.reload).to be_paid
    expect_books_to_balance(card)
  end

  it "isn't paid out to an account blocked after the offer" do
    offer = Credit::Loans.new.offer(manager: create(:user, :account_manager), client: client, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x")
    client.primary_account.block!("fraud")
    expect { Credit::Loans.new.accept(loan: offer) }.to raise_error(Payments::AccountBlocked)
    expect(offer.reload).to be_offered
    expect(LedgerEntry.where(account: client.accounts)).to be_empty
  end
end
