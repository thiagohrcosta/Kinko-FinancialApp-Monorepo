# app/domain/accounts/account.rb
require_relative "errors"

module Accounts
  class Account
    attr_reader :uuid, :currency, :credit_limit_cents

    # credit_limit_cents: how far below zero the owner may go (the overdraft of
    # a checking account, the limit of a card).
    def initialize(uuid, persisted_entries = [], currency: Money::DEFAULT_CURRENCY, credit_limit_cents: 0, blocked: false)
      @uuid = uuid
      @credit_limit_cents = credit_limit_cents
      @blocked = blocked
      @currency = currency
      @persisted_entries = persisted_entries
      @new_entries = []
    end

    def balance
      all_entries.sum(&:signed_amount)
    end

    def credit!(money, transaction_id: nil, description: nil, reference: nil)
      validate_amount!(money)

      register_entry(
        amount_cents: money.amount_cents,
        currency: money.currency,
        entry_type: :credit,
        description: description,
        transaction_id: transaction_id,
        reference: reference
      )
    end

    def blocked? = @blocked

    # What the owner can use now. A blocked account loses its credit.
    def available
      balance + (blocked? ? 0 : credit_limit_cents)
    end

    # allow_negative: only for money the owner doesn't decide to spend: the
    # system account, which stands for money outside Kinko (see
    # Payments::DepositService), and what Kinko charges (interest and fees).
    # settles_debt: the one thing a blocked account can still pay.
    def debit!(money, transaction_id: nil, description: nil, reference: nil, allow_negative: false, settles_debt: false)
      validate_amount!(money)
      unless allow_negative
        raise AccountBlocked if blocked? && !settles_debt
        raise InsufficientFunds if insufficient?(money)
      end

      register_entry(
        amount_cents: money.amount_cents,
        currency: money.currency,
        entry_type: :debit,
        description: description,
        transaction_id: transaction_id,
        reference: reference
      )
    end

    def entries
      all_entries.dup.freeze
    end

    def new_entries
      @new_entries.dup.freeze
    end

    private

    def all_entries
      @persisted_entries + @new_entries
    end

    def validate_amount!(money)
      raise InvalidAmount unless money.positive?
      # The balance is a plain sum of entries, so mixing currencies would
      # silently corrupt it.
      raise CurrencyMismatch unless money.currency == currency
    end

    def insufficient?(money)
      available < money.amount_cents
    end

    def register_entry(**attributes)
      @new_entries << LedgerEntry.new(**attributes)
    end
  end
end
