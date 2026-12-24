module Credit
  # The commercial terms of the Kinko credit products, in one place. The API
  # returns them (.as_json) so every screen states the same numbers the ledger
  # uses, before the customer agrees to anything.
  module Terms
    CARD_LIMITS = [ 0, 1_000_00, 2_000_00, 4_000_00, 5_000_00, 10_000_00, 20_000_00 ].freeze
    OVERDRAFT_LIMITS = CARD_LIMITS
    MAX_INSTALLMENTS = 12

    # Paid by the store on every card sale, on the price of the sale.
    MERCHANT_FEE_BPS = 500

    # 1% a month everywhere. Debt accrues it by the day, 1/30 per day.
    MONTHLY_RATE_BPS = 100
    DAYS_IN_MONTH = 30
    DAILY_DIVISOR = 10_000 * DAYS_IN_MONTH

    # Charged once, on what is unpaid the day after the due date.
    LATE_FEE_BPS = 200

    OVERDRAFT_FREE_DAYS = 15
    BLOCK_AFTER_DAYS = 30

    DUE_DAYS = [ 5, 10, 15, 20, 25 ].freeze
    CLOSES_DAYS_BEFORE_DUE = 7

    def self.as_json(*)
      {
        monthly_rate_bps: MONTHLY_RATE_BPS,
        late_fee_bps: LATE_FEE_BPS,
        overdraft_free_days: OVERDRAFT_FREE_DAYS,
        block_after_days: BLOCK_AFTER_DAYS,
        due_days: DUE_DAYS,
        closes_days_before_due: CLOSES_DAYS_BEFORE_DUE,
        merchant_fee_bps: MERCHANT_FEE_BPS
      }
    end

    # Share of an amount in basis points, rounded half up to the cent.
    def self.share(amount_cents, bps)
      (amount_cents * bps + 5_000) / 10_000
    end

    # One day of interest: [whole cents, remainder to carry to the next day].
    def self.daily_interest(base_cents, remainder)
      (base_cents * MONTHLY_RATE_BPS + remainder).divmod(DAILY_DIVISOR)
    end
  end
end
