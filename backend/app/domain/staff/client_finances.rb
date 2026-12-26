module Staff
  # What each client has and owes, for many clients in a few queries. Everything
  # comes from the ledger; nothing is cached.
  class ClientFinances
    Summary = Data.define(:deposits_cents, :overdraft_cents, :card_cents, :loans_cents) do
      def credit_cents = overdraft_cents + card_cents + loans_cents
      def +(other) = self.class.new(**to_h.merge(other.to_h) { |_, a, b| a + b })
    end
    NONE = Summary.new(deposits_cents: 0, overdraft_cents: 0, card_cents: 0, loans_cents: 0)

    def initialize(users)
      @by_user = Hash.new(NONE)
      Account.from(balances(users), :balances).group("balances.user_id").pluck(*columns).each do |user_id, *cents|
        @by_user[user_id] = Summary.new(**Summary.members.zip(cents.map(&:to_i)).to_h)
      end
    end

    def [](user_id) = @by_user[user_id]
    def total = sum(@by_user.keys)
    def sum(user_ids) = user_ids.map { |id| @by_user[id] }.sum(NONE)

    # Share of all deposits held by the largest depositors, in basis points.
    def concentration_bps(clients: 10)
      total_cents = total.deposits_cents
      return 0 if total_cents.zero?

      @by_user.values.map(&:deposits_cents).max(clients).sum * 10_000 / total_cents
    end

    private

    # Each account counts by itself: money in one doesn't hide the overdraft of another.
    def balances(users)
      Account.where(kind: %w[checking credit_card loan], user_id: users.reorder(nil).select(:id)).joins(:ledger_entries)
             .group(:id, :user_id, :kind)
             .select(:user_id, :kind, "SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END) AS cents")
    end

    def columns
      [ "balances.user_id",
        "COALESCE(SUM(cents) FILTER (WHERE balances.kind = 'checking' AND cents > 0), 0)",
        "COALESCE(-SUM(cents) FILTER (WHERE balances.kind = 'checking' AND cents < 0), 0)",
        "COALESCE(-SUM(cents) FILTER (WHERE balances.kind = 'credit_card'), 0)",
        "COALESCE(-SUM(cents) FILTER (WHERE balances.kind = 'loan'), 0)" ].map { |sql| Arel.sql(sql) }
    end
  end
end
