module Credit
  # Charges Kinko's own account: every one is a debit on the customer's side and
  # a credit on the revenue account, with one transaction id.
  module Ledger
    def self.money(cents) = Accounts::Money.new(cents)

    # Locks everything Kinko's own charges may touch, in the id order every
    # movement uses. Call it before reading what is owed.
    def self.lock!(checking)
      ids = [ checking.id, checking.credit_card&.ledger_account_id, Account.revenue.id ].compact
      Account.where(id: ids).order(:id).lock.load
      checking.reload
    end

    # Interest and fees are owed whatever the limit or status of the account.
    def self.charge!(account, cents, transaction_id:, description:)
      AccountRepository.with_locked(account.uuid, Account.revenue.uuid) do |customer, revenue|
        customer.debit!(money(cents), transaction_id: transaction_id, description: description, allow_negative: true)
        revenue.credit!(money(cents), transaction_id: transaction_id, description: description)
      end
    end
  end
end
