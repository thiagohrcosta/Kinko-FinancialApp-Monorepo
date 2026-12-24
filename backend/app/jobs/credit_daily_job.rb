# The calendar of the credit products: invoices, loans, automatic debit, interest
# and blocks. Scheduled every hour in config/recurring.yml, so an automatic debit is
# tried through the whole due date. Each step only does what is still missing,
# and one customer's failure doesn't stop the others.
class CreditDailyJob < ApplicationJob
  queue_as :default

  def perform(today = nil)
    today = today ? Date.iso8601(today.to_s) : Date.current
    failures = []

    CreditCard.find_each { |card| guard(card, failures) { Credit::RunCardCycle.new.call(card: card, today: today) } }
    Loan.lapsed.update_all(status: "expired", updated_at: Time.current)
    Loan.where(status: "active", autopay: true).find_each do |loan|
      guard(loan, failures) { Credit::RunLoanCycle.new.call(loan: loan, today: today) }
    end
    accounts_with_credit.find_each do |account|
      guard(account, failures) do
        Credit::AccrueOverdraftInterest.new.call(account: account, today: today)
        Credit::BlockForDebt.new.call(account: account, today: today)
      end
    end

    raise "Credit cycle failed for #{failures.join(', ')}" if failures.any?
  end

  private

  def accounts_with_credit
    negative = LedgerEntry.group(:account_id)
                          .having("SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END) < 0")
                          .select(:account_id)
    Account.checking.where("overdraft_limit_cents > 0").or(Account.checking.where(id: negative))
           .or(Account.checking.where(id: CreditCard.select(:checking_account_id)))
  end

  def guard(record, failures)
    yield
  rescue => e
    failures << "#{record.class.name} #{record.id}"
    Rails.logger.error("Credit cycle: #{failures.last}: #{e.class} - #{e.message}")
  end
end
