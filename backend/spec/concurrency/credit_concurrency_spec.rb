require "rails_helper"

# Real transactions, so this file cleans up after itself.
RSpec.describe "Concurrent credit operations", type: :model do
  self.use_transactional_tests = false

  # Declared first: everything created after it is removed afterwards.
  let!(:last_user_id) { User.maximum(:id).to_i }
  let!(:last_account_id) { Account.maximum(:id).to_i }
  let!(:store) { create(:user, :business) }
  let!(:customer) { create(:user) }
  let!(:card) { give_credit(customer, card: 1_000_00) }

  after do
    [ CreditInterestAccrual, CreditCardInvoicePayment, CreditCardInvoiceLine, CreditCardInvoice, CreditCardPurchase,
      CardAuthorization, CreditCard, LedgerEntry, Refund, PaymentRequest ].each(&:delete_all)
    Account.where("id > ?", last_account_id).delete_all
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

  def ready_authorization(charge)
    authorization = Credit::RequestCardAuthorization.new.call(payment_request: charge, account_uuid: customer.primary_account.uuid, installments: 1)
    Credit::VerifyAuthorizationCode.new.call(authorization: authorization, code: authorization.code)
  end

  def charge(cents) = create(:payment_request, merchant: store, amount_cents: cents, max_installments: 12)

  def approve(authorization) = -> { Credit::DecideAuthorization.new.approve(authorization: CardAuthorization.find(authorization.id)).status }

  it "never exceeds the limit with two purchases at once" do
    approvals = Array.new(2) { approve(ready_authorization(charge(600_00))) }
    expect(race(*approvals)).to contain_exactly("approved", Credit::CreditLimitExceeded)
    expect(card.debt_cents).to eq(600_00)
  end

  it "charges once when the customer taps yes twice" do
    authorization = ready_authorization(charge(100_00))
    expect(race(*Array.new(3) { approve(authorization) })).to all(eq("approved"))
    expect(card.debt_cents).to eq(100_00)
  end

  it "pays a charge once when the card and a balance payment race" do
    fund(customer, 100_00)
    request = charge(100_00)
    results = race(approve(ready_authorization(request)),
                   -> { Payments::PayPaymentRequest.new.call(code: request.code, payer: User.find(customer.id)).status })
    # The loser is refused, or sees that the same customer already paid.
    expect(card.debt_cents + (100_00 - balance_of(customer))).to eq(100_00)
    expect(results).to include("approved").or include("paid")
    expect(LedgerEntry.where(transaction_id: request.public_id).count).to eq(2)
  end

  it "pays an invoice once when a manual payment, a deposit and the daily job race" do
    today = Date.current
    approve(ready_authorization(charge(500_00))).call
    invoice = card.invoices.sole
    invoice.update!(status: "overdue", closes_on: today - 9, due_on: today - 2)
    card.reload.block!("overdue")
    deposit(create(:user), 1_00) # creates the system account if the database has none
    fund(customer, 500_00)

    race(-> { Credit::PayInvoice.new.call(invoice: CreditCardInvoice.find(invoice.id)) },
         -> { deposit(customer, 700_00) },
         -> { Credit::RunCardCycle.new.call(card: CreditCard.find(card.id), today: today) })
    # Whatever the order, nothing is paid twice and the books agree.
    expect(card.invoices.reload.sum(&:outstanding_cents)).to eq(card.debt_cents)
    expect(balance_of(customer)).to eq(1_200_00 - invoice.payments.sum(:amount_cents))
    expect(invoice.reload.outstanding_cents).to be >= 0
  end

  it "doesn't deadlock with purchases, refunds and transfers crossing" do
    give_credit(store, card: 1_000_00)
    fund(store, 1_000_00)
    fund(customer, 1_000_00)
    paid = charge(50_00).tap { |c| approve(ready_authorization(c)).call }
    results = race(approve(ready_authorization(charge(20_00))),
                   -> { Payments::CreateRefund.new.call(payment_request: PaymentRequest.find(paid.id)).created },
                   -> { spend(customer, 10_00, to: store) && :sent },
                   -> { spend(store, 10_00, to: customer) && Credit::RunCardCycle.new.call(card: CreditCard.find(card.id)) && :sent })
    expect(results.first(3)).to eq([ "approved", true, :sent ])
    expect(card.invoices.sum(&:outstanding_cents)).to eq(card.debt_cents)
  end
end
