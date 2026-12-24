require "openssl"

# A card payment waiting for its owner's approval, as in 3-D Secure:
#
# 1. The customer picks "Kinko credit card" on Kinko's own checkout page and
#    types their account number (never card data).      → awaiting_code
# 2. Their Kinko app shows a single-use code, valid for one minute. They type it
#    on the checkout page.                             → awaiting_approval
# 3. The app shows the store, total and installments, and asks yes or no.
#                                                      → approved | denied
#
# The code is derived with an HMAC instead of being stored, so a copy of the
# database doesn't reveal it. The store never takes part in any of this.
class CardAuthorization < ApplicationRecord
  STATUSES = %w[awaiting_code awaiting_approval approved denied expired failed].freeze
  CODE_TTL = 1.minute
  APPROVAL_TTL = 5.minutes
  MAX_ATTEMPTS = 5

  belongs_to :payment_request
  belongs_to :credit_card

  validates :status, inclusion: { in: STATUSES }

  STATUSES.each { |s| define_method(:"#{s}?") { status == s } }

  scope :live, -> {
    where(status: "awaiting_code", code_expires_at: Time.current..)
      .or(where(status: "awaiting_approval", approval_expires_at: Time.current..))
  }

  def timed_out?
    (awaiting_code? && code_expires_at <= Time.current) || (awaiting_approval? && approval_expires_at <= Time.current)
  end

  def effective_status = timed_out? ? "expired" : status

  def code
    digest = OpenSSL::HMAC.digest("SHA256", self.class.code_key, public_id)
    format("%06d", digest.unpack1("Q>") % 1_000_000)
  end

  def code_matches?(input)
    ActiveSupport::SecurityUtils.secure_compare(code, input.to_s.gsub(/\s/, ""))
  end

  def plan
    Credit::InstallmentPlan.new(amount_cents: payment_request.amount_cents, installments: installments,
                                interest_free: payment_request.interest_free_installments)
  end

  def self.code_key = Rails.application.key_generator.generate_key("kinko card authorization code", 32)
end
