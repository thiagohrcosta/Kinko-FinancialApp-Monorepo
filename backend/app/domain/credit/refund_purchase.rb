module Credit
  # Returns a card purchase to the card, never to the checking account (that
  # would turn credit into cash). The store gives back the price; Kinko gives
  # back the same share of any installment interest. The card fee is not returned.
  class RefundPurchase
    def initialize(account_repository: AccountRepository)
      @account_repository = account_repository
    end

    def call(payment_request:, refund:)
      purchase = CreditCardPurchase.find_by!(payment_request: payment_request)
      card = purchase.credit_card
      interest = interest_share(purchase, payment_request, refund)
      id = refund.public_id

      @account_repository.with_locked(payment_request.merchant_account.uuid, card.ledger_account.uuid,
                                      Account.revenue.uuid, card.checking_account.uuid) do |store, card_ledger, revenue, _checking|
        price = Ledger.money(refund.amount_cents)
        store.debit!(price, transaction_id: id, description: "Refund to card: #{payment_request.description}")
        card_ledger.credit!(price, transaction_id: id,
                                   description: "Refund from #{payment_request.merchant_display_name}: #{payment_request.description}")
        if interest.positive?
          revenue.debit!(Ledger.money(interest), transaction_id: "interest:#{id}", allow_negative: true,
                                                 description: "Installment interest returned")
          card_ledger.credit!(Ledger.money(interest), transaction_id: "interest:#{id}", description: "Installment interest returned")
        end
        allocate(card, purchase, refund.amount_cents + interest)
      end
      ReleaseBlocks.new.call(account: card.checking_account)
    end

    private

    # Cumulative, so partial refunds that add up to the price return exactly all the interest.
    def interest_share(purchase, payment_request, refund)
      before = payment_request.amount_refunded_cents
      share = ->(refunded) { purchase.interest_cents * refunded / purchase.amount_cents }
      share.call(before + refund.amount_cents) - share.call(before)
    end

    # 1. installments of this purchase not billed yet, last to first;
    # 2. what is already owed on closed and overdue invoices, oldest first;
    # 3. a credit on the current invoice, which carries over if it is larger.
    def allocate(card, purchase, cents)
      card.invoices.where(status: "open").order(due_on: :desc).each do |invoice|
        lines = invoice.lines.where(credit_card_purchase: purchase)
        cents -= credit(invoice, purchase, [ lines.sum(&:signed_cents), cents ].min)
      end
      card.invoices.where(status: %w[closed overdue]).order(:due_on).each do |invoice|
        cents -= credit(invoice, purchase, [ invoice.outstanding_cents, cents ].min)
        invoice.mark_paid! if invoice.outstanding_cents <= 0
      end
      credit(card.invoice_for(0), purchase, cents)
    end

    def credit(invoice, purchase, cents)
      return 0 unless cents.positive?

      invoice.lines.create!(kind: "refund", amount_cents: cents, credit_card_purchase: purchase,
                            description: "Refund: #{purchase.payment_request.merchant_display_name}")
      cents
    end
  end
end
