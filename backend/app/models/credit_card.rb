# A Kinko credit card. It has no number, CVV or plastic: only Kinko knows that a
# customer has one, and every purchase is authorized in the customer's Kinko app
# (see CardAuthorization), so there is nothing a store could leak.
class CreditCard < ApplicationRecord
  OVERDUE = "overdue".freeze

  belongs_to :checking_account, class_name: "Account", inverse_of: :credit_card
  belongs_to :ledger_account, class_name: "Account"
  has_many :invoices, class_name: "CreditCardInvoice", dependent: :restrict_with_exception
  has_many :purchases, class_name: "CreditCardPurchase", dependent: :restrict_with_exception
  has_many :authorizations, class_name: "CardAuthorization", dependent: :restrict_with_exception

  validates :limit_cents, inclusion: { in: ->(_) { Credit::Terms::CARD_LIMITS } }
  validates :due_day, inclusion: { in: ->(_) { Credit::Terms::DUE_DAYS } }

  def user = checking_account.user

  # Everything owed, including installments not billed yet.
  def debt_cents = -ledger_account.balance_cents
  def available_cents = [ limit_cents - debt_cents, 0 ].max

  def blocked? = status == "blocked"
  def usable? = !blocked? && !checking_account.blocked?

  def block!(reason) = update!(status: "blocked", blocked_reason: reason)
  def unblock! = update!(status: "active", blocked_reason: nil)

  # Runs with this card's and its checking account's rows locked, in the same
  # order as every movement of money, so invoices can't change underneath.
  def with_ledger_lock
    transaction do
      Credit::Ledger.lock!(checking_account)
      yield reload
    end
  end

  # The invoice that takes the installment due `months_ahead` cycles from now,
  # created on demand. Call with the ledger lock held.
  def invoice_for(months_ahead, today: Date.current)
    first_due = invoices.where(status: "open").where("closes_on > ?", today).minimum(:due_on) || next_due_on(today)
    due_on = months_ahead.zero? ? first_due : on_due_day(first_due >> months_ahead)
    invoices.find_or_create_by!(due_on: due_on) { |i| i.closes_on = due_on - Credit::Terms::CLOSES_DAYS_BEFORE_DUE }
  end

  # The first due date whose invoice is still taking purchases.
  def next_due_on(today = Date.current)
    due = on_due_day(today)
    due = on_due_day(due >> 1) while due - Credit::Terms::CLOSES_DAYS_BEFORE_DUE <= today
    due
  end

  def on_due_day(date) = Date.new(date.year, date.month, due_day)
end
