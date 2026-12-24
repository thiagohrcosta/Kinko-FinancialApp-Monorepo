module Credit
  # How much credit an account manager can give one client without a general
  # manager. It counts everything the client could owe Kinko, not only the new
  # contract, so a large credit can't be split into small ones.
  module Authority
    ACCOUNT_MANAGER_CENTS = 10_000_00

    # card_limit_cents / overdraft_limit_cents: the limits after the decision.
    # Call with the client locked (Staff::Decision.lock_client!).
    def self.covers?(client:, new_loan_cents: 0, card_limit_cents: nil, overdraft_limit_cents: nil)
      account = client.primary_account
      card = card_limit_cents || account.credit_card&.limit_cents || 0
      overdraft = overdraft_limit_cents || account.overdraft_limit_cents
      card + overdraft + loans_cents(client) + new_loan_cents <= ACCOUNT_MANAGER_CENTS
    end

    def self.exposure_cents(client)
      account = client.primary_account
      (account.credit_card&.limit_cents || 0) + account.overdraft_limit_cents + loans_cents(client)
    end

    # Open debt plus offers the client can still accept.
    def self.loans_cents(client)
      loans = Loan.of(client).includes(:ledger_account)
      loans.where(status: "active").sum(&:outstanding_cents) + loans.awaiting_client.sum(&:principal_cents)
    end
    private_class_method :loans_cents
  end
end
