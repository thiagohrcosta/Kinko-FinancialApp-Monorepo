module Credit
  # Settles a charge with the customer's card. The caller holds the charge lock.
  #
  # Up to three movements, each one debit and one credit:
  #   the sale      card     → store    (the store has the whole price now)
  #   the card fee  store    → Kinko    (5% of the price)
  #   the interest  card     → Kinko    (only if the store doesn't offer it free)
  # The checking account is not involved: a purchase never touches its balance.
  class RecordPurchase
    def initialize(account_repository: AccountRepository)
      @account_repository = account_repository
    end

    def call(payment_request:, card:, plan:)
      fee = Terms.share(payment_request.amount_cents, Terms::MERCHANT_FEE_BPS)
      id = payment_request.public_id
      merchant = payment_request.merchant_account

      @account_repository.with_locked(card.ledger_account.uuid, merchant.uuid, Account.revenue.uuid,
                                      card.checking_account.uuid) do |card_ledger, store, revenue, _checking|
        raise CardUnavailable unless card.reload.usable? && !card.checking_account.reload.blocked?

        price = Ledger.money(payment_request.amount_cents)
        card_ledger.debit!(price, transaction_id: id,
                                  description: "Card purchase at #{payment_request.merchant_display_name}: #{payment_request.description}")
        store.credit!(price, transaction_id: id, description: "Card sale: #{payment_request.description}")

        if fee.positive?
          store.debit!(Ledger.money(fee), transaction_id: "fee:#{id}", allow_negative: true,
                                          description: "Kinko card fee (5%): #{payment_request.description}")
          revenue.credit!(Ledger.money(fee), transaction_id: "fee:#{id}", description: "Card fee")
        end

        if plan.interest_cents.positive?
          interest = Ledger.money(plan.interest_cents)
          card_ledger.debit!(interest, transaction_id: "interest:#{id}", description: "Installment interest")
          revenue.credit!(interest, transaction_id: "interest:#{id}", description: "Installment interest")
        end

        schedule(payment_request, card, plan)
      end
      fee
    rescue Accounts::InsufficientFunds
      raise CreditLimitExceeded
    end

    private

    def schedule(payment_request, card, plan)
      purchase = card.purchases.create!(payment_request: payment_request, amount_cents: payment_request.amount_cents,
                                        interest_cents: plan.interest_cents, installments: plan.installments)
      plan.amounts.each_with_index do |cents, i|
        card.invoice_for(i).lines.create!(kind: "installment", amount_cents: cents, credit_card_purchase: purchase,
                                          installment_number: i + 1,
                                          description: "#{payment_request.merchant_display_name}: #{payment_request.description}")
      end
    end
  end
end
