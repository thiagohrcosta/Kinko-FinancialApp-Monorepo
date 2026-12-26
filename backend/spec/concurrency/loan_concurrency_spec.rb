require "rails_helper"

# Real transactions, so this file cleans up after itself.
RSpec.describe "Concurrent loans and staff decisions", type: :model do
  self.use_transactional_tests = false

  let!(:last_user_id) { User.maximum(:id).to_i }
  let!(:last_account_id) { Account.maximum(:id).to_i }
  let!(:manager) { create(:user, :account_manager) }
  let!(:general) { create(:user, :general_manager) }
  let!(:client) { create(:user, account_manager: manager) }

  before { ensure_revenue_account }

  after do
    [ LoanInstallment, Loan, AccessBlockRequest, AdminAuditEvent, CreditApplication, CreditCard, LedgerEntry ].each(&:delete_all)
    Account.where("id > ?", last_account_id).delete_all
    User.where("id > ?", last_user_id).update_all(account_manager_id: nil)
    User.where("id > ?", last_user_id).delete_all
  end

  # At most 4 jobs: the pool has 5 connections and this thread holds one.
  def race(*jobs)
    barrier = Concurrent::CyclicBarrier.new(jobs.size)
    jobs.map do |job|
      Thread.new do
        ActiveRecord::Base.connection_pool.with_connection do
          barrier.wait
          job.call
        rescue Payments::PaymentError, Accounts::DomainError => e
          e.class
        end
      end
    end.map(&:value)
  end

  def offered(cents = 1_000_00) = Credit::Loans.new.offer(manager: manager, client: client, kind: "personal", amount_cents: cents, months: 12, purpose: "x")

  it "pays a loan out once when the client accepts four times" do
    loan = offered
    statuses = race(*Array.new(4) { -> { Credit::Loans.new.accept(loan: Loan.find(loan.id)).status } })
    expect(statuses).to all(eq("active"))
    expect(balance_of(client)).to eq(1_000_00)
    expect(loan.reload.installments.size).to eq(12)
    expect_books_to_balance
  end

  it "charges an installment once when a click races the automatic debit and a pay-off" do
    loan = Credit::Loans.new.accept(loan: offered)
    fund(client, 500_00)
    pay = -> { Credit::PayLoan.new.installment(loan: Loan.find(loan.id), number: 1).status }
    race(pay, pay, -> { Credit::PayLoan.new.pay_off(loan: Loan.find(loan.id)).status })
    loan.reload
    expect(loan).to be_paid
    expect(loan.outstanding_cents).to eq(0)
    paid = loan.installments.sum { |i| i.principal_cents + i.interest_paid_cents }
    expect(balance_of(client)).to eq(1_500_00 - paid)
  end

  it "can't go over the authority with a card and a loan approved at the same time" do
    application = Credit::Applications.new.apply(user: client, due_day: 10)
    race(-> { Credit::ManagerDecisions.new.approve_application(application: CreditApplication.find(application.id), staff: manager, card_limit_cents: 5_000_00, overdraft_limit_cents: 1_000_00) },
         -> { Credit::Loans.new.offer(manager: manager, client: User.find(client.id), kind: "personal", amount_cents: 6_000_00, months: 12, purpose: "x") })
    expect(Credit::Authority.exposure_cents(client.reload)).to be_between(1, Credit::Authority::ACCOUNT_MANAGER_CENTS)
    expect([ Loan.sole.pending_approval?, CreditApplication.sole.escalated? ].count(true)).to eq(1)
  end

  it "blocks a login once when two approvals race" do
    request = Staff::AccessControl.new.request_block(client: client, by: manager, reason: "x")
    results = race(*Array.new(2) { -> { Staff::AccessControl.new.approve(request: AccessBlockRequest.find(request.id), by: User.find(general.id)).status } })
    expect(results).to contain_exactly("approved", Staff::RequestAlreadyDecided)
    expect(client.reload.session_version).to eq(1)
  end

  it "can't go over the authority while an offer is being accepted" do
    loan = offered(6_000_00)
    race(-> { Credit::Loans.new.accept(loan: Loan.find(loan.id)).status },
         -> { Credit::Loans.new.offer(manager: manager, client: User.find(client.id), kind: "personal", amount_cents: 6_000_00, months: 12, purpose: "x") })
    expect(Loan.where(status: %w[offered active]).sum(:principal_cents)).to eq(6_000_00)
    expect(loan.reload).to be_active
  end

  it "doesn't let an account manager restore the limits a general manager is lowering" do
    card = give_credit(client, card: 20_000_00)
    stale = CreditCard.find(card.id).tap { |c| [ c.limit_cents, c.checking_account.overdraft_limit_cents, c.user ] }
    lower = { card_limit_cents: 1_000_00, overdraft_limit_cents: 0, reason: "Risk" }
    Credit::ManagerDecisions.new.change_limits(card: card, staff: general, **lower)

    expect { Credit::ManagerDecisions.new.change_limits(card: stale, staff: manager, **lower, card_limit_cents: 20_000_00) }
      .to raise_error(Credit::AboveAuthority)
    expect(card.reload.limit_cents).to eq(1_000_00)
  end

  it "makes an offer wait for a decision of the credit back office, and count it" do
    application = Credit::Applications.new.apply(user: client, due_day: 10)
    decided = Concurrent::Event.new
    commit = Concurrent::Event.new
    admin = Thread.new do
      ActiveRecord::Base.connection_pool.with_connection do
        CreditApplication.transaction do
          Credit::Applications.new.approve(application: CreditApplication.find(application.id), admin: general, card_limit_cents: 5_000_00, overdraft_limit_cents: 0)
          decided.set
          commit.wait(5)
        end
      end
    end
    decided.wait(5)
    offer = Thread.new { ActiveRecord::Base.connection_pool.with_connection { Credit::Loans.new.offer(manager: manager, client: User.find(client.id), kind: "personal", amount_cents: 6_000_00, months: 12, purpose: "x").status } }
    expect(offer.join(0.3)).to be_nil
    commit.set
    admin.join
    expect(offer.value).to eq("pending_approval")
  end
end
