class CreditInterestAccrual < ApplicationRecord
  belongs_to :account, optional: true
  belongs_to :credit_card_invoice, optional: true

  def readonly? = persisted?
end
