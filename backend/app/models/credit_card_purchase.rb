# One charge paid with the card. The ledger moved the whole amount at once; the
# installments (CreditCardInvoiceLine) only say when each part is due.
class CreditCardPurchase < ApplicationRecord
  belongs_to :credit_card
  belongs_to :payment_request
  has_many :lines, class_name: "CreditCardInvoiceLine", dependent: :restrict_with_exception
end
