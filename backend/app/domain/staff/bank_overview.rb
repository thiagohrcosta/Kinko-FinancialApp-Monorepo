module Staff
  # The bank in one page, for general managers. Money comes from the ledger:
  #
  #   cash held = customer deposits + Kinko's own money - credit outstanding
  #
  # which is double entry seen from outside. ledger_difference_cents is what is
  # left when every entry is added up: anything but zero is an accounting error.
  class BankOverview
    MONTHS = 12
    SIGNED = "CASE WHEN ledger_entries.entry_type = 'credit' THEN ledger_entries.amount_cents ELSE -ledger_entries.amount_cents END".freeze

    ENTRY_MONTH = Arel.sql("to_char(ledger_entries.created_at, 'YYYY-MM')")

    def initialize(days:, today: Date.current)
      @days = days
      @today = today
      @since = (today - (days - 1)).beginning_of_day
      @everyone = User.where(id: Account.select(:user_id))
      @finances = ClientFinances.new(@everyone)
      @delinquency = Delinquency.new(@everyone)
    end

    def as_json(*)
      { days: @days, money: money, risk: risk, growth: growth, people: people, contracts: Performance.totals(since: @since),
        managers: Performance.new(since: @since, finances: @finances, delinquency: @delinquency).rows, pending: Approvals.counts }
    end

    private

    def money
      total = @finances.total
      by_kind = LedgerEntry.joins(:account).group("accounts.kind").sum(Arel.sql(SIGNED)).transform_values(&:to_i)
      { cash_cents: -by_kind.fetch("system", 0), deposits_cents: total.deposits_cents, own_money_cents: by_kind.fetch("revenue", 0),
        credit_cents: total.credit_cents, overdraft_cents: total.overdraft_cents, card_cents: total.card_cents, loans_cents: total.loans_cents,
        loan_to_deposit_bps: ratio(total.credit_cents, total.deposits_cents), ledger_difference_cents: by_kind.values.sum }
    end

    def risk
      { overdue_cents: @delinquency.total_cents, overdue_clients: @delinquency.rows.size,
        overdue_bps: ratio(@delinquency.total_cents, @finances.total.credit_cents), aging: @delinquency.aging,
        top10_deposits_bps: @finances.concentration_bps }
    end

    def growth
      revenue = entries("revenue").group(ENTRY_MONTH).sum(Arel.sql(SIGNED))
      balances = entries("checking").group(ENTRY_MONTH).sum(Arel.sql(SIGNED))
      clients = User.clients.group(Arel.sql("to_char(users.created_at, 'YYYY-MM')")).count
      running = balances.sum { |month, cents| month < months.first ? cents : 0 }.to_i

      { new_clients: User.clients.where(created_at: @since..).count, revenue_cents: entries("revenue").where(created_at: @since..).sum(Arel.sql(SIGNED)).to_i,
        months: months.map do |month|
          running += balances.fetch(month, 0).to_i
          { month: month, new_clients: clients.fetch(month, 0), revenue_cents: revenue.fetch(month, 0).to_i, client_balances_cents: running }
        end }
    end

    def people
      roles = User.where(role: User::STAFF_ROLES).group(:role).count
      { employees: roles.values.sum, account_managers: roles.fetch("account_manager", 0), general_managers: roles.fetch("general_manager", 0),
        admins: roles.fetch("admin", 0), clients: User.clients.count, clients_without_manager: User.clients.where(account_manager_id: nil).count,
        blocked_logins: User.where.not(access_blocked_at: nil).count }
    end

    def months = @months ||= (0...MONTHS).map { |n| (@today << n).strftime("%Y-%m") }.reverse
    def entries(kind) = LedgerEntry.joins(:account).where(accounts: { kind: kind })
    def ratio(part, whole) = whole.positive? ? part * 10_000 / whole : nil
  end
end
