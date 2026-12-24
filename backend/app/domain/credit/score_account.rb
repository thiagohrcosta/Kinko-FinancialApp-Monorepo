module Credit
  # A transparent 0-100 score from the last 24 months of a checking account, to
  # help an admin choose limits. It never decides anything by itself.
  # Change VERSION with the formula: decisions keep the version they used.
  class ScoreAccount
    VERSION = 2
    MONTHS = 24
    MIN_HISTORY_MONTHS = 6
    # Average monthly income (cents) → points out of 25.
    INCOME_BANDS = { 20_000_00 => 25, 10_000_00 => 22, 5_000_00 => 18, 4_000_00 => 16, 2_000_00 => 12, 1_000_00 => 8, 500_00 => 4 }.freeze
    # Score → highest limit suggested.
    LIMIT_BANDS = { 95 => 20_000_00, 85 => 10_000_00, 75 => 5_000_00, 65 => 4_000_00, 50 => 2_000_00, 30 => 1_000_00 }.freeze

    def call(account:, today: Date.current)
      @account = account
      @today = today
      @start = (today << MONTHS)
      age = age_in_months
      window = age.clamp(1, MONTHS)
      flows = monthly_flows
      average_income = flows.values.sum { |f| f[:income] } / window
      average_balance = average_daily_balance

      points = {
        regular_income: 25 * [ flows.count { |_, f| f[:income].positive? }, MONTHS ].min / MONTHS,
        income_level: INCOME_BANDS.find { |floor, _| average_income >= floor }&.last || 0,
        balance_kept: average_income.positive? ? (20 * average_balance / average_income).clamp(0, 20) : 0,
        money_in_vs_out: 15 * [ flows.count { |_, f| f[:income].positive? && f[:income] >= f[:spending] }, window ].min / window,
        account_age: 15 * [ age, MONTHS ].min / MONTHS
      }
      penalties = debt_penalties
      score = (points.values.sum - penalties.values.sum).clamp(0, 100)

      {
        version: VERSION, score: score, points: points, penalties: penalties,
        inputs: { average_monthly_income_cents: average_income, average_balance_cents: average_balance,
                  account_age_months: age, months_with_income: flows.count { |_, f| f[:income].positive? } },
        flags: { insufficient_history: age < MIN_HISTORY_MONTHS },
        suggested_limit_cents: suggest(score, average_income),
        months: flows.sort.map { |month, f| { month: month, income_cents: f[:income], spending_cents: f[:spending] } }
      }
    end

    private

    def age_in_months
      opened = @account.created_at.to_date
      (@today.year - opened.year) * 12 + @today.month - opened.month - (@today.day < opened.day ? 1 : 0)
    end

    # { "2026-01" => { income:, spending: } }. Money returned by someone this
    # account also pays is not income: it could go round and round. Neither is
    # money Kinko lent.
    def monthly_flows
      rows = @account.ledger_entries.where(created_at: @start.beginning_of_day..)
                     .joins("LEFT JOIN ledger_entries other ON other.transaction_id = ledger_entries.transaction_id " \
                            "AND other.account_id <> ledger_entries.account_id")
                     .joins("LEFT JOIN accounts other_account ON other_account.id = other.account_id")
                     .where("ledger_entries.entry_type = 'debit' OR other_account.kind IS DISTINCT FROM 'loan'")
                     .group("to_char(ledger_entries.created_at, 'YYYY-MM')", "other.account_id", "ledger_entries.entry_type")
                     .sum("ledger_entries.amount_cents").sort_by { |(month, *), _| month }
      sent = Hash.new(0)
      rows.each { |(_, other, type), cents| sent[other] += cents if type == "debit" && other }

      rows.each_with_object({}) do |((month, other, type), cents), flows|
        flow = flows[month] ||= { income: 0, spending: 0 }
        next flow[:spending] += cents if type == "debit"

        returned = other ? [ cents, sent[other] ].min : 0
        sent[other] -= returned if other
        flow[:income] += cents - returned
      end
    end

    def average_daily_balance
      nets = @account.ledger_entries.group("DATE(ledger_entries.created_at)")
                     .sum("CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END")
      first = [ @start, @account.created_at.to_date ].max
      balance = nets.sum { |day, cents| day < first ? cents : 0 }.to_i
      days = (first..@today).map { |day| balance += nets.fetch(day, 0).to_i }
      days.sum / days.size
    end

    def debt_penalties
      late = @account.credit_card ? CreditCardInvoiceLine.where(kind: "late_fee", credit_card_invoice: @account.credit_card.invoices).count : 0
      late_loans = LoanInstallment.joins(:loan).where(loans: { checking_account_id: @account.id })
                                  .where("due_on < COALESCE(loan_installments.paid_at::date, ?)", @today).count
      { overdue_invoices: [ late * 10, 30 ].min, late_loan_installments: [ late_loans * 10, 30 ].min,
        negative_balance: @account.balance_cents.negative? ? 10 : 0,
        blocked: @account.blocked? ? 20 : 0 }
    end

    def suggest(score, average_income)
      ceiling = [ LIMIT_BANDS.find { |floor, _| score >= floor }&.last || 0, average_income ].min
      Terms::CARD_LIMITS.select { |limit| limit <= ceiling }.max
    end
  end
end
