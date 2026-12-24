module Credit
  # Step 3: the card's owner answers yes or no in their Kinko app. Approving
  # settles the charge. Lock order: authorization, charge, accounts.
  class DecideAuthorization
    def approve(authorization:)
      failure = nil
      ActiveRecord::Base.transaction do
        authorization.lock!
        next if authorization.approved? # double tap: the same result

        failure = reason_not_to_settle(authorization)
        next if failure

        # The savepoint undoes a refused purchase but keeps the refusal.
        ActiveRecord::Base.transaction(requires_new: true) { settle(authorization) }
        authorization.update!(status: "approved")
      rescue Payments::PaymentError => e
        failure = e
        authorization.update!(status: "failed", failure_code: e.code)
      end
      raise failure if failure

      authorization
    end

    def deny(authorization:)
      authorization.with_lock do
        next if authorization.denied?
        raise AuthorizationNotPending unless authorization.awaiting_code? || authorization.awaiting_approval?

        authorization.update!(status: "denied")
      end
      authorization
    end

    private

    def reason_not_to_settle(authorization)
      if authorization.timed_out? || authorization.expired?
        authorization.update!(status: "expired")
        return AuthorizationExpired.new
      end
      AuthorizationNotPending.new unless authorization.awaiting_approval?
    end

    def settle(authorization)
      request = authorization.payment_request
      request.lock!
      raise Payments::AlreadyPaid if request.paid?
      raise Payments::Canceled if request.canceled?
      raise Payments::Expired if request.expired_now?

      card = authorization.credit_card
      plan = authorization.plan
      fee = RecordPurchase.new.call(payment_request: request, card: card, plan: plan)
      request.update!(status: "paid", paid_at: Time.current, payer_account: card.checking_account, fee_cents: fee,
                      payment_method: "credit_card", installments: plan.installments, interest_cents: plan.interest_cents)
      request.notify_merchant("payment_request.paid")
    end
  end
end
