module Credit
  # Step 1 of a card payment, from Kinko's own checkout page: the customer
  # typed an account number and chose the installments. Moves no money.
  class RequestCardAuthorization
    WINDOW = 10.minutes
    MAX_PER_WINDOW = 5

    def call(payment_request:, account_uuid:, installments:)
      ensure_payable!(payment_request)
      InstallmentPlan.find!(payment_request, installments)
      card = find_card!(account_uuid)
      raise Payments::OwnPaymentRequest if payment_request.merchant_account_id == card.checking_account_id

      authorization = card.with_lock do
        raise TooManyAuthorizations if card.authorizations.where(created_at: WINDOW.ago..).count >= MAX_PER_WINDOW

        # Only the newest request of a charge counts.
        card.authorizations.live.where(payment_request: payment_request).update_all(status: "expired", updated_at: Time.current)
        card.authorizations.create!(payment_request: payment_request, installments: Integer(installments.to_s, 10),
                                    code_expires_at: CardAuthorization::CODE_TTL.from_now)
      end
      Notifier.call(card.user, "card_authorization", authorization_id: authorization.public_id)
      authorization
    end

    private

    def ensure_payable!(payment_request)
      raise Payments::TestModeCharge unless payment_request.livemode
      raise Payments::AlreadyPaid if payment_request.paid?
      raise Payments::Canceled if payment_request.canceled?
      raise Payments::Expired if payment_request.expired_now?
    end

    def find_card!(account_uuid)
      account = Account.checking.find_by(uuid: account_uuid.to_s.strip.downcase)
      raise Payments::AccountNotFound.new("We couldn't find this account number", param: "account_uuid") unless account

      card = account.credit_card or raise NoCreditCard
      raise CardUnavailable unless card.usable?

      card
    end
  end
end
