module Credit
  # The schedule of a loan: equal installments (the standard annuity formula),
  # in integer cents and exact fractions, never floats. Each one pays the month's
  # interest on what is still owed, and the rest is principal. The last one takes
  # the rounding, so the principal adds up to the cent.
  class LoanPlan
    Part = Data.define(:number, :principal_cents, :interest_cents) do
      def amount_cents = principal_cents + interest_cents
    end

    attr_reader :principal_cents, :months, :monthly_rate_bps

    def initialize(principal_cents:, months:, monthly_rate_bps:)
      @principal_cents = principal_cents
      @months = months
      @monthly_rate_bps = monthly_rate_bps
    end

    def parts
      @parts ||= begin
        left = principal_cents
        (1..months).map do |number|
          interest = Terms.share(left, monthly_rate_bps)
          principal = number == months ? left : installment_cents - interest
          left -= principal
          Part.new(number: number, principal_cents: principal, interest_cents: interest)
        end
      end
    end

    def installment_cents
      @installment_cents ||= begin
        rate = Rational(monthly_rate_bps, 10_000)
        (rate.zero? ? Rational(principal_cents, months) : principal_cents * rate / (1 - (1 + rate)**-months)).ceil
      end
    end

    def total_cents = parts.sum(&:amount_cents)
    def interest_cents = total_cents - principal_cents
  end
end
