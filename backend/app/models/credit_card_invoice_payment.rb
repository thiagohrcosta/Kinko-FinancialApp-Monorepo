class CreditCardInvoicePayment < ApplicationRecord
  SOURCES = %w[manual autopay settlement].freeze

  belongs_to :credit_card_invoice, inverse_of: :payments

  validates :source, inclusion: { in: SOURCES }
  validates :amount_cents, numericality: { only_integer: true, greater_than: 0 }

  def readonly? = persisted?
end
