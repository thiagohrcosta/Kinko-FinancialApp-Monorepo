module Credit
  # Blocks a checking account when its debt is too old or too large:
  # - balance negative, or an invoice unpaid, for BLOCK_AFTER_DAYS; or
  # - INTEREST took the debt to the overdraft limit. Using the whole limit in a
  #   purchase is allowed and doesn't block by itself.
  # A blocked account can still receive money (see SettleDebt).
  class BlockForDebt
    def call(account:, today: Date.current)
      Account.transaction do
        account.lock!
        next if account.blocked? || !(too_old?(account, today) || limit_reached_by_interest?(account))

        account.block!(Account::DEBT)
        Notifier.call(account.user, "account_blocked")
      end
    end

    private

    def too_old?(account, today)
      limit = today - Terms::BLOCK_AFTER_DAYS
      since = BalanceHistory.new(account).negative_since(today)
      return true if since && since <= limit

      account.credit_card&.invoices&.where(status: "overdue", due_on: ..limit)&.exists?
    end

    def limit_reached_by_interest?(account)
      balance = account.balance_cents
      balance.negative? && balance <= -account.overdraft_limit_cents &&
        CreditInterestAccrual.where(account: account).where("interest_cents > 0")
                             .where(accrued_on: BalanceHistory.new(account).negative_since(Date.current)..).exists?
    end
  end
end
