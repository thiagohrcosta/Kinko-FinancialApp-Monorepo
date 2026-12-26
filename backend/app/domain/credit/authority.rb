module Credit
  # How much credit an account manager can give one client without a general
  # manager. It counts everything the client could owe Kinko, not only the new
  # contract, so a large credit can't be split into small ones.
  module Authority
    ACCOUNT_MANAGER_CENTS = 10_000_00

    # Call with the client locked (Staff::Decision.lock_client!).
    def self.covers?(client:, new_loan_cents: 0, **limits)
      exposure_cents(client, **limits) + new_loan_cents <= ACCOUNT_MANAGER_CENTS
    end

    # card_limit_cents / overdraft_limit_cents: the limits after a decision.
    # What is already owed counts even above the limit: lowering a limit
    # doesn't make the debt go away.
    def self.exposure_cents(client, card_limit_cents: nil, overdraft_limit_cents: nil)
      account = client.primary_account
      card = account.credit_card
      card_cents = [ card_limit_cents || card&.limit_cents || 0, card&.debt_cents || 0 ].max
      overdraft_cents = [ overdraft_limit_cents || account.overdraft_limit_cents, -account.balance_cents ].max

      card_cents + overdraft_cents + loans_cents(client)
    end

    # Open debt plus offers the client can still accept.
    def self.loans_cents(client)
      loans = Loan.of(client).includes(:ledger_account)
      loans.active.sum(&:outstanding_cents) + loans.awaiting_client.sum(&:principal_cents)
    end
    private_class_method :loans_cents
  end
end
