module Credit
  # Runs in the same transaction as any money entering a checking account
  # (AccountRepository.with_locked calls it, with the rows already locked).
  #
  # The negative balance is covered by the money itself, because the balance is
  # the sum of the entries. What is left pays overdue invoices, oldest first.
  # After BLOCK_AFTER_DAYS the account is blocked and the whole card debt is
  # due, so it pays every invoice. The rest stays with the customer.
  class SettleDebt
    def call(account:)
      card = account.credit_card
      return unless card || account.blocked_by_debt?

      invoices_due(account, card).each do |invoice|
        own_money = account.balance_cents
        break unless own_money.positive?

        PayInvoice.new.call(invoice: invoice, amount_cents: [ own_money, invoice.outstanding_cents ].min,
                            source: "settlement", own_money_only: true)
      end
      ReleaseBlocks.new.call(account: account)
    end

    private

    def invoices_due(account, card)
      return [] unless card

      scope = account.blocked_by_debt? ? card.invoices.where.not(status: "paid") : card.invoices.where(status: "overdue")
      scope.order(:due_on).select { |invoice| invoice.outstanding_cents.positive? }
    end
  end
end
