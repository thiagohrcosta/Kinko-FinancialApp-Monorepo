# Append-only: an installment is never edited. A refund is a new line.
class CreditCardInvoiceLine < ApplicationRecord
  DEBITS = %w[installment late_fee interest carried_out].freeze
  CREDITS = %w[refund carried_in].freeze
  CHARGES = %w[late_fee interest].freeze

  belongs_to :credit_card_invoice, inverse_of: :lines
  belongs_to :credit_card_purchase, optional: true

  validates :kind, inclusion: { in: DEBITS + CREDITS }
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0 }

  def self.kinds_all = DEBITS + CREDITS
  def readonly? = persisted?

  def signed_cents = CREDITS.include?(kind) ? -amount_cents : amount_cents
end
