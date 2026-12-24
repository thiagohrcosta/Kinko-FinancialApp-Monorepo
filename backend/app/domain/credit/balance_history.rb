module Credit
  # The balance of an account at the end of each UTC day, rebuilt from the ledger.
  class BalanceHistory
    def initialize(account)
      running = 0
      @points = account.ledger_entries.order(:id).pluck(:created_at, :entry_type, :amount_cents).map do |at, type, cents|
        running += type == "credit" ? cents : -cents
        [ at, running ]
      end
    end

    def at_end_of(day)
      up_to(day).last&.last || 0
    end

    # First day of the current run of negative balance, as of the end of `day`;
    # nil when the balance is not negative.
    def negative_since(day)
      points = up_to(day)
      return nil unless points.last&.last&.negative?

      start = points.rindex { |_, balance| balance >= 0 }
      points[start ? start + 1 : 0].first.to_date
    end

    private

    def up_to(day)
      limit = (day + 1).beginning_of_day
      @points.take_while { |at, _| at < limit }
    end
  end
end
