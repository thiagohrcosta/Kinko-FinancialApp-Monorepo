module Staff
  # Who is late, how much and for how long: overdue card invoices, overdue loan
  # installments, and overdrafts past their free period.
  class Delinquency
    BUCKETS = { "1-30" => 1..30, "31-60" => 31..60, "61-90" => 61..90, "90+" => 91.. }.freeze

    Debt = Data.define(:kind, :amount_cents, :days_late)
    Row = Data.define(:client_id, :debts) do
      def amount_cents = debts.sum(&:amount_cents)
      def days_late = debts.map(&:days_late).max
      def bucket = BUCKETS.find { |_, range| range.cover?(days_late) }.first

      def as_json(*)
        { overdue_cents: amount_cents, days_late: days_late, bucket: bucket,
          debts: debts.map { |d| { kind: d.kind, amount_cents: d.amount_cents, days_late: d.days_late } } }
      end
    end

    attr_reader :rows

    def initialize(users, today: Date.current)
      @ids = users.reorder(nil).select(:id)
      @today = today
      debts = Hash.new { |hash, id| hash[id] = [] }
      [ invoices, installments, overdrafts ].each do |source|
        source.each { |client_id, debt| debts[client_id] << debt if debt.amount_cents.positive? && debt.days_late.positive? }
      end
      # Worst first: the oldest debt, then the largest.
      @rows = debts.map { |id, list| Row.new(client_id: id, debts: list) }.sort_by { |row| [ -row.days_late, -row.amount_cents ] }
    end

    def [](client_id) = by_client[client_id]
    def client_ids = by_client.keys
    def total_cents = rows.sum(&:amount_cents)

    # Each debt goes in the bucket of its own age.
    def aging
      debts = rows.flat_map(&:debts)
      BUCKETS.map do |label, range|
        { bucket: label, amount_cents: debts.select { |d| range.cover?(d.days_late) }.sum(&:amount_cents),
          clients: rows.count { |row| row.bucket == label } }
      end
    end

    private

    def by_client = @by_client ||= rows.index_by(&:client_id)

    def invoices
      CreditCardInvoice.where(status: "overdue").joins(credit_card: :checking_account).where(accounts: { user_id: @ids })
                       .includes(:lines, :payments, credit_card: :checking_account).map do |invoice|
        owed = invoice.lines.sum(&:signed_cents) - invoice.payments.sum(&:amount_cents)
        [ invoice.credit_card.checking_account.user_id, Debt.new(kind: "card_invoice", amount_cents: owed, days_late: (@today - invoice.due_on).to_i) ]
      end
    end

    def installments
      LoanInstallment.where(paid_at: nil, due_on: ...@today).joins(loan: :checking_account)
                     .merge(Loan.active).where(accounts: { user_id: @ids }).includes(loan: :checking_account)
                     .group_by { |i| i.loan.checking_account.user_id }.map do |client_id, late|
        [ client_id, Debt.new(kind: "loan", amount_cents: late.sum { |i| i.amount_due_cents(@today) }, days_late: late.map { |i| i.days_late(@today) }.max) ]
      end
    end

    # The history is only read for the few accounts that are negative now.
    def overdrafts
      accounts = Account.checking.where(user_id: @ids)
      negative = accounts.joins(:ledger_entries).group(:id)
                         .having("SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END) < 0")
      accounts.where(id: negative.select(:id)).filter_map do |account|
        since = Credit::BalanceHistory.new(account).negative_since(@today) or next
        days = (@today - since).to_i - Credit::Terms::OVERDRAFT_FREE_DAYS
        [ account.user_id, Debt.new(kind: "overdraft", amount_cents: -account.balance_cents, days_late: days) ]
      end
    end
  end
end
