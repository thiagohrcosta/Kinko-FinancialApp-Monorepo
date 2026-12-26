class AccountRepository
  def self.load(account_id)
    record = Account.find_by!(uuid: account_id)

    entries = record.ledger_entries.order(:id).map do |entry|
      Accounts::LedgerEntry.new(
        amount_cents: entry.amount_cents,
        currency: entry.currency,
        entry_type: entry.entry_type.to_sym,
        description: entry.description,
        transaction_id: entry.transaction_id,
        reference: entry.reference
      )
    end

    Accounts::Account.new(record.uuid, entries, credit_limit_cents: credit_limit(record), blocked: record.blocked?)
  end

  def self.credit_limit(record)
    case record.kind
    when "credit_card" then CreditCard.find_by!(ledger_account_id: record.id).limit_cents
    when "loan" then Loan.find_by!(ledger_account_id: record.id).principal_cents
    else record.overdraft_limit_cents
    end
  end
  private_class_method :credit_limit

  # Runs a balance-changing operation atomically:
  #   1. locks the account rows (SELECT ... FOR UPDATE), always in id order
  #      so two operations on the same pair of accounts cannot deadlock;
  #   2. loads the domain accounts only after the lock, so the balance seen
  #      by `debit!` cannot be changed by a concurrent request;
  #   3. yields them, then persists every new entry in the same transaction;
  #   4. money that entered a checking account pays its owner's overdue debt
  #      (Credit::SettleDebt). The customer's card account is locked in step 1
  #      together with the others, so step 4 never takes a lock out of order.
  #
  # Usage:
  #   AccountRepository.with_locked(from_uuid, to_uuid) do |from, to|
  #     from.debit!(money)
  #     to.credit!(money)
  #   end
  def self.with_locked(*uuids)
    uuids = uuids.flatten

    ActiveRecord::Base.transaction do
      cards = CreditCard.joins(:checking_account).where(checking_account: { uuid: uuids.uniq })
      locked = Account.where(uuid: uuids.uniq).or(Account.where(id: cards.select(:ledger_account_id))).order(:id).lock.to_a
      missing = uuids.uniq - locked.map(&:uuid)
      raise ActiveRecord::RecordNotFound, "Account not found: #{missing.join(', ')}" if missing.any?

      accounts = uuids.map { |uuid| load(uuid) }
      result = yield(*accounts)
      accounts.each { |account| save(account) }
      accounts.each { |account| settle_debt(account) if account.new_entries.any? { |e| e.entry_type == :credit } }
      result
    end
  end

  def self.settle_debt(domain_account)
    record = Account.checking.find_by(uuid: domain_account.uuid)
    Credit::SettleDebt.new.call(account: record) if record
  end
  private_class_method :settle_debt

  # The ledger is append-only: only new entries are written; existing
  # entries are never updated or deleted.
  def self.save(domain_account)
    record = Account.find_by!(uuid: domain_account.uuid)

    ActiveRecord::Base.transaction do
      domain_account.new_entries.each do |entry|
        record.ledger_entries.create!(
          amount_cents: entry.amount_cents,
          currency: entry.currency,
          entry_type: entry.entry_type.to_s,
          description: entry.description,
          transaction_id: entry.transaction_id,
          reference: entry.reference
        )
      end
    end
  end
end
