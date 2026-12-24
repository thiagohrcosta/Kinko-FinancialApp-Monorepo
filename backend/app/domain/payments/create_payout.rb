module Payments
  # Pays another Kinko account from the merchant's balance.
  #
  # Exactly once per idempotency key, even with concurrent retries:
  # - both accounts are locked first, so every payout of a merchant is
  #   serialized and a retry sees the payout the first attempt committed;
  # - the ledger legs use the payout's public_id as transaction_id, and the
  #   unique (account_id, transaction_id) index makes a second debit
  #   impossible even if the code above had a bug.
  #
  # The accounts must be locked BEFORE inserting the payout: its foreign keys
  # take a shared lock on both account rows, and two payouts upgrading that
  # lock would deadlock.
  #
  # Without enough balance the payout is saved as "failed" and
  # InsufficientFunds is raised. A failed payout moved no money, so retrying
  # with the same key tries the same payout again.
  class CreatePayout
    Result = Struct.new(:payout, :created, keyword_init: true)

    def initialize(account_repository: AccountRepository)
      @account_repository = account_repository
    end

    def call(merchant:, destination_account_uuid:, amount_cents:, description:, idempotency_key:,
             external_reference: nil, metadata: {}, livemode: true, api_key: nil)
      account = merchant.primary_account
      destination = ::Account.checking.find_by(uuid: destination_account_uuid.to_s)
      raise AccountNotFound.new(param: "destination_account_uuid") unless destination
      raise SameAccount.new(param: "destination_account_uuid") if destination.id == account.id

      attrs = {
        amount_cents: parse_amount(amount_cents),
        currency: Accounts::Money::DEFAULT_CURRENCY,
        description: description.to_s.strip,
        external_reference: external_reference.presence&.to_s,
        metadata: metadata.presence || {}
      }
      fingerprint = CreatePaymentRequest.fingerprint(attrs.merge(destination_account_uuid: destination.uuid))

      result = @account_repository.with_locked(account.uuid, destination.uuid) do |from, to|
        payout = Payout.find_by(merchant_account: account, livemode: livemode, idempotency_key: idempotency_key)
        ensure_same_request!(payout, fingerprint) if payout
        next Result.new(payout: payout, created: false) if payout&.paid?

        payout ||= Payout.create!(**attrs, merchant_account: account, destination_account: destination,
                                           merchant_api_key: api_key, livemode: livemode,
                                           idempotency_key: idempotency_key, request_fingerprint: fingerprint)
        settle(payout, from, to)
        Result.new(payout: payout, created: true)
      end

      # Raised only now: inside the transaction it would roll back the failed
      # payout and its webhook.
      raise InsufficientFunds if result.payout.failed?

      result
    rescue Accounts::AccountBlocked
      raise AccountBlocked
    end

    private

    def settle(payout, from, to)
      move_money(payout, from, to) if payout.livemode
      payout.update!(status: "paid", paid_at: Time.current, failure_code: nil)
      payout.notify_merchant("payout.paid")
    rescue Accounts::InsufficientFunds
      # debit! refuses before registering any entry. A retry that fails again
      # is not a new event.
      return if payout.failed?

      payout.update!(status: "failed", failure_code: InsufficientFunds.code)
      payout.notify_merchant("payout.failed")
    end

    def move_money(payout, from, to)
      money = Accounts::Money.new(payout.amount_cents, payout.currency)
      recipient = payout.destination_account.user.display_name
      sender = payout.merchant_account.user.display_name

      from.debit!(money, transaction_id: payout.public_id, description: "Payout to #{recipient}: #{payout.description}")
      to.credit!(money, transaction_id: payout.public_id, description: "Payout from #{sender}: #{payout.description}")
    end

    def parse_amount(raw)
      # Integer("10.5") is nil (rejected); Integer(10.5) would silently truncate.
      amount = raw.is_a?(Integer) ? raw : Integer(raw.to_s, exception: false)
      raise InvalidParams.new("amount_cents must be a positive integer", param: "amount_cents") unless amount&.positive?

      amount
    end

    def ensure_same_request!(payout, fingerprint)
      return if ActiveSupport::SecurityUtils.secure_compare(payout.request_fingerprint, fingerprint)

      raise IdempotencyConflict
    end
  end
end
