module Credit
  # The commercial terms of loans, in one place, like Credit::Terms for the card.
  # Every loan costs the same as the overdraft, so moving a debt into a loan never makes it dearer.
  module LoanTerms
    Product = Data.define(:monthly_rate_bps, :months, :amount_cents)

    PRODUCTS = {
      # Free use, shorter.
      "personal" => Product.new(monthly_rate_bps: Terms::MONTHLY_RATE_BPS, months: 1..24, amount_cents: 100_00..20_000_00),
      # For one purchase the client describes, longer.
      "financing" => Product.new(monthly_rate_bps: Terms::MONTHLY_RATE_BPS, months: 6..60, amount_cents: 1_000_00..100_000_00)
    }.freeze

    OFFER_VALID_DAYS = 7

    def self.as_json(*)
      {
        products: PRODUCTS.map do |kind, product|
          { kind: kind, monthly_rate_bps: product.monthly_rate_bps, min_months: product.months.min, max_months: product.months.max,
            min_cents: product.amount_cents.min, max_cents: product.amount_cents.max }
        end,
        late_fee_bps: Terms::LATE_FEE_BPS, late_monthly_rate_bps: Terms::MONTHLY_RATE_BPS, offer_valid_days: OFFER_VALID_DAYS
      }
    end

    # Checked terms for a new loan, or an error the API can return.
    def self.parse!(kind:, amount_cents:, months:)
      product = PRODUCTS[kind.to_s] || invalid!("kind", "must be one of #{PRODUCTS.keys.join(', ')}")
      amount = integer(amount_cents)
      invalid!("amount_cents", "must be between #{product.amount_cents.min} and #{product.amount_cents.max}") unless product.amount_cents.cover?(amount)
      term = integer(months)
      invalid!("months", "must be between #{product.months.min} and #{product.months.max}") unless product.months.cover?(term)

      { kind: kind.to_s, principal_cents: amount, months: term, monthly_rate_bps: product.monthly_rate_bps }
    end

    def self.integer(raw) = raw.is_a?(Integer) ? raw : Integer(raw.to_s, 10, exception: false)
    private_class_method :integer

    def self.invalid!(param, message)
      raise Payments::InvalidParams.new("#{param} #{message}", param: param)
    end
    private_class_method :invalid!
  end
end
