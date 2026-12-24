# A monthly invoice. Its amounts are never stored: they are the sum of its lines
# minus its payments. Across all invoices of a card that sum equals the card's
# debt in the ledger.
#
# open    taking purchases (payments are already accepted)
# closed  waiting for payment until due_on
# overdue not paid by due_on: late fee, daily interest, card blocked
# paid    nothing left to pay
class CreditCardInvoice < ApplicationRecord
  STATUSES = %w[open closed overdue paid].freeze

  belongs_to :credit_card
  has_many :lines, -> { order(:id) }, class_name: "CreditCardInvoiceLine", dependent: :restrict_with_exception,
                                      inverse_of: :credit_card_invoice
  has_many :payments, -> { order(:id) }, class_name: "CreditCardInvoicePayment", dependent: :restrict_with_exception,
                                         inverse_of: :credit_card_invoice

  validates :status, inclusion: { in: STATUSES }

  STATUSES.each { |s| define_method(:"#{s}?") { status == s } }

  def total_cents(before: nil) = signed_sum(CreditCardInvoiceLine.kinds_all, before)
  def paid_cents(before: nil) = scoped(payments, before).sum(:amount_cents)
  def outstanding_cents(before: nil) = total_cents(before: before) - paid_cents(before: before)

  # What the customer bought (no late fee or interest). Interest is charged on
  # this part only: never on the fee, never on earlier interest.
  def principal_cents(before: nil)
    signed_sum(CreditCardInvoiceLine.kinds_all - CreditCardInvoiceLine::CHARGES, before)
  end

  def mark_paid! = update!(status: "paid", paid_at: Time.current)

  private

  def scoped(relation, before)
    relation = relation.unscope(:order)
    before ? relation.where(created_at: ...before) : relation
  end

  def signed_sum(kinds, before)
    sums = scoped(lines, before).where(kind: kinds).group(:kind).sum(:amount_cents)
    sums.sum { |kind, cents| CreditCardInvoiceLine::CREDITS.include?(kind) ? -cents : cents }
  end
end
