module Credit
  # Lifts the blocks Kinko set because of debt, as soon as the debt is paid.
  # - card blocked by an overdue invoice: no overdue invoice left;
  # - account blocked after 30 days: the overdraft AND the whole card are paid.
  # Blocks set by a person are never touched.
  class ReleaseBlocks
    def call(account:)
      Account.transaction do
        Account.where(id: [ account.id, account.credit_card&.ledger_account_id ].compact).order(:id).lock.load
        account.reload
        card = account.credit_card&.reload

        if account.blocked_by_debt? && !account.balance_cents.negative? && (card.nil? || !card.debt_cents.positive?)
          account.unblock!
          Notifier.call(account.user, "account_unblocked")
        end
        if card&.blocked_reason == CreditCard::OVERDUE && card.invoices.where(status: "overdue").none?
          card.unblock!
          Notifier.call(account.user, "credit_card_unblocked")
        end
      end
    end
  end
end
