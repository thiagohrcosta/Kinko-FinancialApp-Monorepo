# Money returned to the payer of a paid charge, in full or in part. A charge
# can have several refunds; their sum is tracked on the charge
# (amount_refunded_cents) and can never exceed the amount paid.
class Refund < ApplicationRecord
  belongs_to :payment_request, inverse_of: :refunds

  validates :amount_cents, numericality: { only_integer: true, greater_than: 0 }
  validates :reason, length: { maximum: 140 }

  def as_json(*)
    {
      id: public_id,
      object: "refund",
      livemode: livemode,
      amount_cents: amount_cents,
      currency: payment_request.currency,
      reason: reason,
      status: status,
      created_at: created_at&.iso8601
    }
  end
end
