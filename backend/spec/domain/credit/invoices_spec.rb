require "rails_helper"

RSpec.describe "Invoices, late payment and account blocks" do
  let(:customer) { create(:user) }
  # Due on the 10th: closes on the 3rd.
  let!(:card) { give_credit(customer, card: 10_000_00, overdraft: overdraft, autopay: autopay) }
  let(:overdraft) { 0 }
  let(:autopay) { false }
  let(:invoice) { card.invoices.order(:due_on).first }

  def buy(cents, on:, installments: 1)
    travel_to(on.to_time(:utc) + 12.hours) { buy_with_card(customer, cents, installments: installments) }
  end

  def date(month, day, year = 2027) = Date.new(year, month, day)

  describe "cycle" do
    it "puts a purchase made on the closing day in the next invoice" do
      buy(10_00, on: date(1, 2))
      buy(20_00, on: date(1, 3))
      expect(card.invoices.order(:due_on).map { |i| [ i.due_on, i.outstanding_cents ] })
        .to eq([ [ date(1, 10), 10_00 ], [ date(2, 10), 20_00 ] ])
    end

    it "spreads installments over the year end" do
      buy(30_00, on: date(11, 20, 2026), installments: 3)
      expect(card.invoices.order(:due_on).pluck(:due_on)).to eq([ date(12, 10, 2026), date(1, 10), date(2, 10) ])
    end

    it "changes the due day from the next invoice" do
      buy(30_00, on: date(1, 1), installments: 3)
      travel_to(Time.utc(2027, 1, 1, 13)) { Credit::ChangeDueDay.new.call(card: card, due_day: 25) }
      expect(card.invoices.order(:due_on).pluck(:due_on)).to eq([ date(1, 10), date(2, 25), date(3, 25) ])
    end
  end

  describe "paying" do
    before { buy(100_00, on: date(1, 1)) }

    it "accepts early and partial payments, gives the limit back and refuses more than is owed" do
      fund(customer, 200_00)
      travel_to(Time.utc(2027, 1, 2)) do
        Credit::PayInvoice.new.call(invoice: invoice, amount_cents: 40_00)
        expect(card.available_cents).to eq(10_000_00 - 60_00)
        expect { Credit::PayInvoice.new.call(invoice: invoice, amount_cents: 60_01) }.to raise_error(Credit::PaymentExceedsInvoice)
        Credit::PayInvoice.new.call(invoice: invoice)
      end
      run_day(date(1, 3))

      expect(invoice.reload).to be_paid
      expect(balance_of(customer)).to eq(100_00)
      expect_books_to_balance(card)
    end

    it "pays once per idempotency key" do
      fund(customer, 200_00)
      2.times { Credit::PayInvoice.new.call(invoice: invoice, amount_cents: 10_00, idempotency_key: "k") }
      expect(balance_of(customer)).to eq(190_00)
      expect { Credit::PayInvoice.new.call(invoice: invoice, amount_cents: 11_00, idempotency_key: "k") }
        .to raise_error(Payments::IdempotencyConflict)
    end
  end

  describe "automatic debit" do
    let(:autopay) { true }

    context "with an overdraft of $5,000" do
      let(:overdraft) { 5_000_00 }

      it "goes from $2,000 to -$1,000 for a $3,000 invoice, with $4,000 left" do
        travel_to(Time.utc(2027, 1, 1)) { fund(customer, 2_000_00) }
        buy(3_000_00, on: date(1, 1))
        run_days(date(1, 3)..date(1, 12))

        expect(balance_of(customer)).to eq(-1_000_00)
        expect(AccountRepository.load(customer.primary_account.uuid).available).to eq(4_000_00)
        expect(invoice).to be_paid
        expect(invoice.payments.sole.source).to eq("autopay")
        expect_books_to_balance(card)
      end
    end

    it "debits nothing when the money doesn't cover the invoice" do
      travel_to(Time.utc(2027, 1, 1)) { fund(customer, 99_99) }
      buy(100_00, on: date(1, 1))
      run_days(date(1, 3)..date(1, 10))

      expect(balance_of(customer)).to eq(99_99)
      expect(invoice).to be_closed
    end
  end

  describe "not paid on the due date" do
    before do
      buy(3_000_00, on: date(1, 1))
      run_days(date(1, 3)..date(1, 10))
    end

    it "is not late on the due date itself" do
      expect(invoice).to be_closed
      expect(card.reload).to be_usable
    end

    it "charges 2% once and 1% a month by the day, only on the purchases, and blocks the card" do
      # Jan 11 to Feb 9: 30 finished days on $3,000 = $30.00.
      run_days(date(1, 11)..date(2, 10))
      CreditDailyJob.perform_now(date(2, 10))

      lines = invoice.lines.reorder(nil).group(:kind).sum(:amount_cents)
      expect(lines).to eq("installment" => 3_000_00, "late_fee" => 60_00, "interest" => 30_00)
      expect(card.reload).to have_attributes(status: "blocked", blocked_reason: "overdue")
      expect_books_to_balance(card)
    end

    it "charges the same after days of downtime" do
      run_day(date(2, 10))
      expect(invoice.lines.where(kind: "interest").sum(:amount_cents)).to eq(30_00)
      expect(invoice.lines.where(kind: "late_fee").sum(:amount_cents)).to eq(60_00)
    end

    it "refuses new purchases, then a deposit pays the invoice, unblocks the card and keeps the rest" do
      run_day(date(1, 11))
      expect { buy(1_00, on: date(1, 11)) }.to raise_error(Credit::CardUnavailable)

      travel_to(Time.utc(2027, 1, 11, 15)) { deposit(customer, 4_000_00) }

      expect(balance_of(customer)).to eq(4_000_00 - 3_060_00)
      expect(invoice.reload).to be_paid
      expect(card.reload).to be_usable
      expect_books_to_balance(card)
    end

    it "keeps the card blocked after a partial deposit" do
      run_day(date(1, 11))
      travel_to(Time.utc(2027, 1, 11, 15)) { deposit(customer, 1_000_00) }

      expect(balance_of(customer)).to eq(0)
      expect(invoice.reload.outstanding_cents).to eq(2_060_00)
      expect(card.reload).not_to be_usable
    end
  end

  describe "30 days of debt" do
    before do
      buy(400_00, on: date(1, 1), installments: 4)
      run_days(date(1, 3)..date(2, 8))
    end

    it "blocks the account on day 30, and it still receives money" do
      expect(customer.primary_account).not_to be_blocked
      run_day(date(2, 9))

      expect(customer.primary_account.reload).to be_blocked_by_debt
      travel_to(Time.utc(2027, 2, 9, 12)) { deposit(customer, 10_00) }
      expect(balance_of(customer)).to eq(0)
      expect { spend(customer, 1) }.to raise_error(Accounts::AccountBlocked)
    end

    it "is released only when the WHOLE card balance is paid, future installments included" do
      run_day(date(2, 9))
      travel_to(Time.utc(2027, 2, 9, 12)) do
        overdue = invoice.reload.outstanding_cents
        deposit(customer, overdue)
        expect(invoice.reload).to be_paid
        expect(customer.primary_account.reload).to be_blocked

        deposit(customer, card.debt_cents + 25_00)
        expect(customer.primary_account.reload).not_to be_blocked
        expect(balance_of(customer)).to eq(25_00)
        expect(card.reload).to be_usable
        expect(card.debt_cents).to eq(0)
      end
      expect_books_to_balance(card)
    end
  end
end
