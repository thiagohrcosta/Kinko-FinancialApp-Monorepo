module Credit
  # Pays an invoice, in full or in part, from the customer's checking account.
  # May use the overdraft, except to settle debt with incoming money.
  class PayInvoice
    def initialize(account_repository: AccountRepository)
      @account_repository = account_repository
    end

    # own_money_only: never take the balance below zero.
    def call(invoice:, amount_cents: nil, source: "manual", idempotency_key: nil, own_money_only: false)
      card = invoice.credit_card
      checking = card.checking_account

      payment = @account_repository.with_locked(checking.uuid, card.ledger_account.uuid) do |from, to|
        existing = invoice.payments.find_by(idempotency_key: idempotency_key) if idempotency_key.present?
        next replay(existing, amount_cents) if existing

        invoice.reload
        outstanding = invoice.outstanding_cents
        raise NothingToPay unless outstanding.positive?

        amount = parse(amount_cents, outstanding)
        raise PaymentExceedsInvoice if amount > outstanding
        raise Accounts::InsufficientFunds if own_money_only && from.balance < amount

        settle(invoice, from, to, amount, source, idempotency_key).tap do
          invoice.mark_paid! if amount == outstanding && !invoice.open?
        end
      end
      ReleaseBlocks.new.call(account: checking)
      payment
    end

    private

    def settle(invoice, from, to, amount, source, idempotency_key)
      id = SecureRandom.uuid
      from.debit!(Ledger.money(amount), transaction_id: id, settles_debt: true,
                                        description: "Card invoice due #{invoice.due_on.strftime('%b %-d, %Y')}")
      to.credit!(Ledger.money(amount), transaction_id: id, description: "Invoice payment")
      invoice.payments.create!(amount_cents: amount, source: source, transaction_id: id, idempotency_key: idempotency_key.presence)
    end

    def parse(raw, outstanding)
      return outstanding if raw.nil?

      amount = raw.is_a?(Integer) ? raw : Integer(raw.to_s, exception: false)
      raise Payments::InvalidParams.new("amount_cents must be a positive integer", param: "amount_cents") unless amount&.positive?

      amount
    end

    def replay(existing, amount_cents)
      raise Payments::IdempotencyConflict if amount_cents.present? && amount_cents.to_s != existing.amount_cents.to_s

      existing
    end
  end
end
