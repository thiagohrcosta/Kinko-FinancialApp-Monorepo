module Payments
  # Refunds a paid charge, in full (no amount) or in part. Several partial
  # refunds are allowed until the whole amount is refunded.
  #
  # Live charges move money back in the ledger: the merchant is debited and
  # the payer credited, under the same locks as a payment (charge row first,
  # then both accounts in id order), with the refund's public_id as the
  # transaction id. A merchant without enough balance gets
  # insufficient_funds_for_refund and nothing changes. A charge paid with the
  # Kinko card is refunded to the card (Credit::RefundPurchase). Test charges never
  # touch the ledger.
  class CreateRefund
    Result = Struct.new(:refund, :created, keyword_init: true)

    def initialize(account_repository: AccountRepository)
      @account_repository = account_repository
    end

    def call(payment_request:, amount_cents: nil, reason: nil, idempotency_key: nil)
      reason = reason.to_s.strip.presence
      fingerprint = CreatePaymentRequest.fingerprint(amount_cents: amount_cents&.to_s, reason: reason)

      ActiveRecord::Base.transaction do
        payment_request.lock!

        if idempotency_key.present?
          existing = payment_request.refunds.find_by(idempotency_key: idempotency_key)
          next replay(existing, fingerprint) if existing
        end

        raise NotRefundable unless payment_request.paid?

        amount = parse_amount(amount_cents, payment_request)
        raise RefundExceedsAmount if amount > payment_request.refundable_cents

        refund = payment_request.refunds.create!(amount_cents: amount, reason: reason, livemode: payment_request.livemode,
                                                 idempotency_key: idempotency_key.presence,
                                                 request_fingerprint: fingerprint)
        return_money(payment_request, refund) if payment_request.livemode
        payment_request.update!(amount_refunded_cents: payment_request.amount_refunded_cents + amount)
        payment_request.notify_merchant("payment_request.refunded")

        Result.new(refund: refund, created: true)
      end
    rescue Accounts::InsufficientFunds
      raise RefundInsufficientFunds
    rescue Accounts::AccountBlocked
      raise AccountBlocked
    end

    private

    def parse_amount(raw, payment_request)
      return payment_request.refundable_cents.nonzero? || raise(RefundExceedsAmount) if raw.nil?

      amount = raw.is_a?(Integer) ? raw : Integer(raw.to_s, exception: false)
      raise InvalidParams.new("amount_cents must be a positive integer", param: "amount_cents") unless amount&.positive?

      amount
    end

    def return_money(payment_request, refund)
      if payment_request.payment_method == "credit_card"
        Credit::RefundPurchase.new(account_repository: @account_repository).call(payment_request: payment_request, refund: refund)
      else
        move_money(payment_request, refund)
      end
    end

    def move_money(payment_request, refund)
      money = Accounts::Money.new(refund.amount_cents, payment_request.currency)
      payer = payment_request.payer_account
      merchant = payment_request.merchant_account

      @account_repository.with_locked(merchant.uuid, payer.uuid) do |from, to|
        from.debit!(money, transaction_id: refund.public_id,
                           description: "Refund to #{payer.user.full_name}: #{payment_request.description}")
        to.credit!(money, transaction_id: refund.public_id,
                          description: "Refund from #{payment_request.merchant_display_name}: #{payment_request.description}")
      end
    end

    def replay(existing, fingerprint)
      unless existing.request_fingerprint && ActiveSupport::SecurityUtils.secure_compare(existing.request_fingerprint, fingerprint)
        raise IdempotencyConflict
      end

      Result.new(refund: existing, created: false)
    end
  end
end
