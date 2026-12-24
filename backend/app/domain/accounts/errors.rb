module Accounts
  class DomainError < StandardError; end

  class InvalidAmount < DomainError
    def initialize(msg = "Amount must be positive")
      super
    end
  end

  class InsufficientFunds < DomainError
    def initialize(msg = "Insufficient funds for this operation")
      super
    end
  end

  class AccountBlocked < DomainError
    def initialize(msg = "This account is blocked until its debt is paid")
      super
    end
  end

  class CurrencyMismatch < DomainError
    def initialize(msg = "Currency does not match the account currency")
      super
    end
  end

  class AccountNotFound < DomainError; end
  class InvalidAccount < DomainError; end
  class InvalidEntryType < StandardError; end
end
