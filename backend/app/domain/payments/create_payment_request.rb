require "digest"

module Payments
  # Creates a charge for a merchant. With an idempotency key, retrying the
  # same request returns the original charge instead of creating a new one;
  # reusing the key with ANY different parameter is a conflict (409).
  class CreatePaymentRequest
    Result = Struct.new(:payment_request, :created, keyword_init: true)

    def call(merchant:, amount_cents:, description:, external_reference: nil, expires_in: nil,
             metadata: {}, idempotency_key: nil, api_key: nil, livemode: true, success_url: nil, cancel_url: nil,
             max_installments: nil, interest_free_installments: nil)
      account = merchant.primary_account
      attrs = {
        # Integer("10.5") is nil (rejected); Integer(10.5) would silently truncate.
        amount_cents: amount_cents.is_a?(Integer) ? amount_cents : Integer(amount_cents.to_s, exception: false),
        currency: Accounts::Money::DEFAULT_CURRENCY,
        description: description.to_s.strip,
        external_reference: external_reference.presence,
        metadata: metadata.presence || {},
        livemode: livemode,
        success_url: success_url.presence,
        cancel_url: cancel_url.presence
      }
      # Only what the merchant sent goes in the fingerprint: its card defaults may
      # change between a request and its retry.
      card_params = { max_installments: parse_installments(max_installments),
                      interest_free_installments: parse_boolean(interest_free_installments) }.compact
      fingerprint = self.class.fingerprint(attrs.merge(expires_in: expires_in.presence&.to_s, **card_params))

      if idempotency_key.present?
        existing = PaymentRequest.find_by(merchant_account: account, livemode: livemode, idempotency_key: idempotency_key)
        return replay(existing, attrs, fingerprint) if existing
      end

      request = PaymentRequest.create!(
        **attrs,
        max_installments: merchant.card_max_installments,
        interest_free_installments: merchant.card_interest_free,
        **card_params,
        merchant_account: account,
        merchant_api_key: api_key,
        idempotency_key: idempotency_key.presence,
        request_fingerprint: fingerprint,
        expires_at: Time.current + ttl(expires_in)
      )
      Result.new(payment_request: request, created: true)
    rescue ActiveRecord::RecordNotUnique
      # A concurrent request with the same idempotency key won the race.
      existing = PaymentRequest.find_by!(merchant_account: account, livemode: livemode, idempotency_key: idempotency_key)
      replay(existing, attrs, fingerprint)
    end

    # SHA-256 of every create parameter, normalized (metadata keys sorted),
    # so a replay with any difference is detected.
    def self.fingerprint(params)
      normalized = params.transform_values { |v| v.is_a?(Hash) ? v.transform_keys(&:to_s).sort.to_h : v }
      Digest::SHA256.hexdigest(normalized.sort_by { |k, _| k.to_s }.to_h.to_json)
    end

    private

    def replay(existing, attrs, fingerprint)
      same = if existing.request_fingerprint
        ActiveSupport::SecurityUtils.secure_compare(existing.request_fingerprint, fingerprint)
      else
        # Charges created before fingerprints existed.
        attrs.slice(:amount_cents, :currency, :description, :external_reference).all? { |k, v| existing.public_send(k) == v }
      end
      raise IdempotencyConflict unless same

      Result.new(payment_request: existing, created: false)
    end

    def parse_installments(raw)
      return if raw.nil?

      number = raw.is_a?(Integer) ? raw : Integer(raw.to_s, 10, exception: false)
      return number if number&.between?(0, Credit::Terms::MAX_INSTALLMENTS)

      raise InvalidParams.new("max_installments must be an integer from 0 to 12", param: "max_installments")
    end

    def parse_boolean(raw)
      return raw if [ nil, true, false ].include?(raw)
      return raw == "true" if %w[true false].include?(raw)

      raise InvalidParams.new("interest_free_installments must be true or false", param: "interest_free_installments")
    end

    def ttl(expires_in)
      return PaymentRequest::DEFAULT_TTL if expires_in.blank?

      seconds = Integer(expires_in, exception: false)
      raise InvalidParams.new("expires_in must be an integer number of seconds", param: "expires_in") unless seconds

      seconds.seconds.clamp(PaymentRequest::MIN_TTL, PaymentRequest::MAX_TTL)
    end
  end
end
