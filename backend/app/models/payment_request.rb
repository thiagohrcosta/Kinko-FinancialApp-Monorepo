# A charge created by a merchant and paid by a Kinko user with the
# copy-and-paste code (or its QR code), or on the hosted checkout page.
#
# Test mode charges (livemode: false) are created with test API keys, are
# paid with a simulation and never write ledger entries.
class PaymentRequest < ApplicationRecord
  STATUSES = %w[pending paid canceled expired].freeze
  DEFAULT_TTL = 24.hours
  MAX_TTL = 30.days
  MIN_TTL = 5.minutes

  belongs_to :merchant_account, class_name: "Account"
  belongs_to :payer_account, class_name: "Account", optional: true
  belongs_to :merchant_api_key, optional: true
  has_many :refunds, -> { order(:id) }, dependent: :restrict_with_exception, inverse_of: :payment_request

  validates :amount_cents, numericality: { only_integer: true, greater_than: 0 }
  validates :currency, presence: true
  validates :description, presence: true, length: { maximum: 140 }
  validates :external_reference, length: { maximum: 100 }
  validates :status, inclusion: { in: STATUSES }
  validates :expires_at, presence: true
  validate :redirect_urls_must_be_valid, on: :create

  before_validation :assign_code, on: :create

  STATUSES.each do |s|
    define_method(:"#{s}?") { status == s }
  end

  # pending past expires_at is effectively expired, even before the sweeper
  # job (ExpirePaymentRequestsJob) persists it.
  def expired_now?
    expired? || (pending? && expires_at <= Time.current)
  end

  # Call with the row locked (or from the sweeper's locked batch).
  def expire!
    return unless pending? && expires_at <= Time.current

    update!(status: "expired")
    notify_merchant("payment_request.expired")
  end

  def notify_merchant(event_type)
    WebhookDelivery.enqueue_for(user: merchant_user, event_type: event_type, data: as_merchant_json)
  end

  def merchant_user
    merchant_account.user
  end

  def merchant_display_name
    merchant_user.display_name
  end

  def merchant_summary
    { name: merchant_display_name, sector: merchant_user.business_sector, account_uuid: merchant_account.uuid }
  end

  def effective_status
    expired_now? ? "expired" : status
  end

  def refundable_cents
    paid? ? amount_cents - amount_refunded_cents : 0
  end

  def checkout_url
    "#{Rails.configuration.x.kinko.checkout_base_url}/pay/#{code}"
  end

  # Where the hosted checkout sends the customer. The merchant must still
  # confirm the payment with a webhook or a GET: a redirect can be forged.
  def success_redirect_url
    success_url && Payments::RedirectUrl.with_params(success_url, payment_request: public_id)
  end

  def cancel_redirect_url
    cancel_url && Payments::RedirectUrl.with_params(cancel_url, payment_request: public_id)
  end

  # The representation returned to merchants (API and webhooks).
  def as_merchant_json
    {
      id: public_id,
      object: "payment_request",
      livemode: livemode,
      code: code,
      status: effective_status,
      amount_cents: amount_cents,
      fee_cents: fee_cents,
      # null until paid. "credit_card" is all a store ever learns about the card.
      payment_method: payment_method,
      installments: installments,
      max_installments: max_installments,
      interest_free_installments: interest_free_installments,
      amount_refunded_cents: amount_refunded_cents,
      refunded: paid? && amount_refunded_cents == amount_cents,
      currency: currency,
      description: description,
      external_reference: external_reference,
      metadata: metadata,
      checkout_url: checkout_url,
      success_url: success_url,
      cancel_url: cancel_url,
      expires_at: expires_at.iso8601,
      paid_at: paid_at&.iso8601,
      canceled_at: canceled_at&.iso8601,
      payer: payer_account && { account_uuid: payer_account.uuid, name: payer_account.user.full_name },
      refunds: refunds.map(&:as_json),
      created_at: created_at.iso8601,
      updated_at: updated_at.iso8601
    }
  end

  private

  def assign_code
    self.code ||= loop do
      candidate = Payments::PaymentCode.generate
      break candidate unless self.class.exists?(code: candidate)
    end
  end

  def redirect_urls_must_be_valid
    { success_url: success_url, cancel_url: cancel_url }.each do |attr, value|
      next if value.nil? || Payments::RedirectUrl.valid?(value)

      errors.add(attr, Rails.env.local? ? "must be an absolute http(s) URL" : "must be an absolute https URL")
    end
  end
end
