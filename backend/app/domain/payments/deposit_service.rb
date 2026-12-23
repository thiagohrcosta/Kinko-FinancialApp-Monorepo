module Payments
  class DepositService
    SYSTEM_ACCOUNT_UUID = ENV.fetch("SYSTEM_ACCOUNT_UUID")

    # Raised instead of ActiveRecord::RecordNotFound so callers do not mistake a
    # misconfigured environment for an unknown user account: the Stripe webhook
    # re-raises it, the event claim rolls back and Stripe retries the delivery.
    class SystemAccountMissing < StandardError; end

    def initialize(account_repository:)
      @account_repository = account_repository
    end

    # currency: ISO code reported by the payment provider. It must match the
    # Kinko ledger currency; the domain raises CurrencyMismatch otherwise.
    def call(account_uuid:, amount_cents:, reference: nil, currency: Accounts::Money::DEFAULT_CURRENCY)
      money = Accounts::Money.new(amount_cents, currency.to_s.upcase)
      unless Account.exists?(uuid: SYSTEM_ACCOUNT_UUID)
        raise SystemAccountMissing, "System account #{SYSTEM_ACCOUNT_UUID} does not exist (run bin/rails db:seed)"
      end

      @account_repository.with_locked(account_uuid, SYSTEM_ACCOUNT_UUID) do |user_account, system_account|
        user_account.credit!(money, description: "Deposit from Card Payment", reference: reference)
        system_account.credit!(money, description: "Card Payment Processed", reference: reference)
      end

      # Only notify once the deposit is committed (callers may wrap this
      # service in a larger transaction, e.g. the Stripe webhook).
      ActiveRecord.after_all_transactions_commit { notify_deposit(account_uuid, amount_cents) }
    end

    private

    def notify_deposit(account_uuid, amount_cents)
      user = Account.find_by!(uuid: account_uuid).user

      ActionCable.server.broadcast(
        "notifications:user:#{user.id}",
        {
          type: "balance_updated",
          account_uuid: account_uuid,
          amount_cents: amount_cents,
          timestamp: Time.current.iso8601
        }
      )

      Rails.logger.info("✓ Deposit notification sent to user:#{user.id}")
    rescue => e
      # A failed notification must never fail the deposit.
      Rails.logger.error("Failed to send deposit notification: #{e.message}")
    end
  end
end
