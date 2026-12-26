require "rails_helper"

RSpec.describe "Card purchases and refunds" do
  let(:customer) { create(:user) }
  let(:store) { create(:user, :business) }
  let!(:card) { give_credit(customer, card: 10_000_00) }

  it "pays the store 95% at once and never touches the customer's balance" do
    fund(customer, 1_000_00)
    charge = buy_with_card(customer, 10_000_00, installments: 10, merchant: store)

    expect(balance_of(customer)).to eq(1_000_00)
    expect(balance_of(store)).to eq(9_500_00)
    expect(Account.revenue.balance_cents).to eq(500_00)
    expect(card.available_cents).to eq(0)
    expect(charge).to have_attributes(status: "paid", payment_method: "credit_card", installments: 10, fee_cents: 500_00)
    expect(card.invoices.order(:due_on).map(&:outstanding_cents)).to eq([ 1_000_00 ] * 10)
    expect_books_to_balance(card)
  end

  it "charges installment interest to the customer, not to the store" do
    buy_with_card(customer, 1_200_00, installments: 12, merchant: store, interest_free: false)

    expect(balance_of(store)).to eq(1_140_00)
    expect(card.debt_cents).to eq(1_279_44)
    expect(Account.revenue.balance_cents).to eq(60_00 + 79_44)
    expect_books_to_balance(card)
  end

  it "refuses a purchase above the limit and writes nothing" do
    charge = create(:payment_request, merchant: store, amount_cents: 10_000_01, max_installments: 12)
    expect { authorize_card(customer, charge) }.to raise_error(Credit::CreditLimitExceeded)

    expect(charge.reload).to be_pending
    expect(LedgerEntry.count).to eq(0)
    expect(CardAuthorization.sole).to have_attributes(status: "failed", failure_code: "credit_limit_exceeded")
  end

  it "counts interest against the limit" do
    charge = create(:payment_request, merchant: store, amount_cents: 10_000_00, max_installments: 12, interest_free_installments: false)
    expect { authorize_card(customer, charge, 12) }.to raise_error(Credit::CreditLimitExceeded)
    expect(LedgerEntry.count).to eq(0)
  end

  it "takes the fee even when the store's account is blocked" do
    store.primary_account.block!(Account::DEBT)
    buy_with_card(customer, 100_00, merchant: store)
    expect(balance_of(store)).to eq(95_00)
  end

  describe "refunds" do
    def refund(charge, cents = nil, key: nil)
      Payments::CreateRefund.new.call(payment_request: charge, amount_cents: cents, idempotency_key: key)
    end

    before { fund(store, 1_000_00) }

    it "go to the card, last installments first, and the 5% fee stays" do
      charge = buy_with_card(customer, 300_00, installments: 3, merchant: store)
      refund(charge, 150_00)

      expect(card.invoices.order(:due_on).map(&:outstanding_cents)).to eq([ 100_00, 50_00, 0 ])
      expect(balance_of(customer)).to eq(0)
      expect(balance_of(store)).to eq(1_000_00 + 285_00 - 150_00)
      expect(card.available_cents).to eq(10_000_00 - 150_00)
      expect_books_to_balance(card)
    end

    it "return exactly all the installment interest once fully refunded" do
      charge = buy_with_card(customer, 100_00, installments: 7, merchant: store, interest_free: false)
      [ 33_33, 33_33, nil ].each { |cents| refund(charge.reload, cents) }

      expect(card.debt_cents).to eq(0)
      expect(Account.revenue.balance_cents).to eq(5_00)
      expect_books_to_balance(card)
    end

    it "become a credit on the next invoices when everything was already paid" do
      travel_to(Time.utc(2027, 1, 1)) { @charge = buy_with_card(customer, 100_00, merchant: store) }
      fund(customer, 100_00)
      run_day(Date.new(2027, 1, 3))
      travel_to(Time.utc(2027, 1, 4)) do
        Credit::PayInvoice.new.call(invoice: card.invoices.sole)
        refund(@charge)
        expect(balance_of(customer)).to eq(0)
        expect(card.debt_cents).to eq(-100_00)
        buy_with_card(customer, 30_00, merchant: store)
      end
      run_day(Date.new(2027, 2, 3))

      expect(card.invoices.order(:due_on).pluck(:status)).to eq(%w[paid paid open])
      expect(card.invoices.order(:due_on).last.outstanding_cents).to eq(-70_00)
      expect_books_to_balance(card)
    end

    it "happen once per idempotency key" do
      charge = buy_with_card(customer, 100_00, merchant: store)
      2.times { refund(charge, 40_00, key: "r1") }
      expect(card.debt_cents).to eq(60_00)
    end
  end

  it "refunds an invoice that is already closed, and closes the debt" do
    buyer = create(:user)
    merchant = create(:user, :business)
    card = give_credit(buyer)
    charge = buy_with_card(buyer, 300_00, merchant: merchant)
    fund(merchant, 100_00)
    invoice = card.invoices.sole
    run_day(invoice.closes_on)
    Payments::CreateRefund.new.call(payment_request: charge, amount_cents: nil)
    expect(invoice.reload).to be_paid
    expect_books_to_balance(card)
  end
end
