module Credit
  # Interest on a negative checking balance: free for the first 15 days in a
  # row, then 1% a month by the day, from day 16. Not retroactive.
  #
  # Accrues every finished day not accrued yet, in order. One row per account
  # and day (unique index), so running it again changes nothing.
  class AccrueOverdraftInterest
    LOOKBACK = 90 # days: how much downtime it can catch up

    def call(account:, today: Date.current)
      Account.transaction do
        Ledger.lock!(account)
        history = BalanceHistory.new(account)
        last = CreditInterestAccrual.where(account: account).order(:accrued_on).last
        first_day = [ last&.accrued_on&.next_day, today - LOOKBACK ].compact.max

        (first_day..today.yesterday).each { |day| last = accrue(account, history, day, last) || last }
      end
    end

    private

    def accrue(account, history, day, last)
      since = history.negative_since(day)
      return if since.nil? || day < since + Terms::OVERDRAFT_FREE_DAYS

      owed = -history.at_end_of(day) + interest_posted_late(account, day)
      carried = last&.accrued_on == day - 1 ? last.remainder : 0
      cents, remainder = Terms.daily_interest(owed, carried)

      if cents.positive?
        Ledger.charge!(account, cents, transaction_id: "overdraft-interest:#{account.id}:#{day}",
                                       description: "Overdraft interest for #{day.strftime('%b %-d')}")
      end
      CreditInterestAccrual.create!(account: account, accrued_on: day, base_cents: owed, rate_bps: Terms::MONTHLY_RATE_BPS,
                                    interest_cents: cents, remainder: remainder)
    end

    # When catching up, interest of earlier days was written after `day` ended.
    def interest_posted_late(account, day)
      CreditInterestAccrual.where(account: account, accrued_on: ...day)
                           .where(created_at: (day + 1).beginning_of_day..).sum(:interest_cents)
    end
  end
end
