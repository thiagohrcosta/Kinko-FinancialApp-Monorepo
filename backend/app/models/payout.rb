# Money a merchant sends from its Kinko balance to another Kinko account
# (e.g. a marketplace paying a seller their share of a sale).
#
# Created and settled by Payments::CreatePayout in one transaction, so
# merchants only ever see "paid" or "failed". Test payouts (livemode: false)
# never write ledger entries.
class Payout < ApplicationRecord
  STATUSES = %w[pending paid failed].freeze
  MAX_AMOUNT_CENTS = (2**63) - 1 # bigint

  belongs_to :merchant_account, class_name: "Account"
  belongs_to :destination_account, class_name: "Account"
  belongs_to :merchant_api_key, optional: true

  validates :amount_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_AMOUNT_CENTS }
  validates :currency, presence: true
  validates :description, presence: true, length: { maximum: 140 }
  validates :external_reference, length: { maximum: 100 }
  validates :idempotency_key, presence: true, length: { maximum: 255 }
  validates :status, inclusion: { in: STATUSES }

  STATUSES.each do |s|
    define_method(:"#{s}?") { status == s }
  end

  def notify_merchant(event_type)
    WebhookDelivery.enqueue_for(user: merchant_account.user, event_type: event_type, data: as_merchant_json)
  end

  # The representation returned to merchants (API and webhooks). It doesn't
  # include the recipient's name: an account number must not reveal its owner.
  def as_merchant_json
    {
      id: public_id,
      object: "payout",
      livemode: livemode,
      status: status,
      amount_cents: amount_cents,
      currency: currency,
      destination_account_uuid: destination_account.uuid,
      description: description,
      external_reference: external_reference,
      metadata: metadata,
      failure_code: failure_code,
      paid_at: paid_at&.iso8601,
      created_at: created_at.iso8601,
      updated_at: updated_at.iso8601
    }
  end
end
