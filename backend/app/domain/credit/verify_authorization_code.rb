module Credit
  # Step 2: the code shown in the customer's app, typed on the checkout page.
  # It works once, for one minute, and allows a few attempts.
  class VerifyAuthorizationCode
    def call(authorization:, code:)
      # Errors are raised after the transaction, so the failed attempt is kept.
      error = authorization.with_lock { check(authorization, code) }
      raise error if error

      Notifier.call(authorization.credit_card.user, "card_authorization", authorization_id: authorization.public_id)
      authorization
    end

    private

    def check(authorization, code)
      if authorization.timed_out? || authorization.expired?
        authorization.update!(status: "expired")
        return AuthorizationExpired.new
      end
      return AuthorizationNotPending.new unless authorization.awaiting_code?

      if authorization.code_matches?(code)
        authorization.update!(status: "awaiting_approval", approval_expires_at: CardAuthorization::APPROVAL_TTL.from_now)
        return nil
      end

      attempts = authorization.attempts + 1
      locked_out = attempts >= CardAuthorization::MAX_ATTEMPTS
      authorization.update!(attempts: attempts, **(locked_out ? { status: "failed", failure_code: "too_many_attempts" } : {}))
      locked_out ? TooManyAuthorizations.new("Too many wrong codes. Start the payment again.") : InvalidAuthorizationCode.new(param: "code")
    end
  end
end
