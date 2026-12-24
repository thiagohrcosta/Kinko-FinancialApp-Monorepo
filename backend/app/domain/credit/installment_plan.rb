module Credit
  # How a purchase is split. Integer cents and exact fractions, never floats.
  #
  # Interest-free: the installments add up to the price, and the cents that
  # don't divide go to the first one ($100.00 in 3 = 33.34 + 33.33 + 33.33).
  # With interest (the store decided not to offer it free): equal installments
  # at 1% a month on what is left to pay (the standard annuity formula).
  class InstallmentPlan
    attr_reader :amount_cents, :installments, :interest_free

    def initialize(amount_cents:, installments:, interest_free: true)
      @amount_cents = amount_cents
      @installments = installments
      @interest_free = interest_free || installments == 1
    end

    # Every option a charge offers.
    def self.options(payment_request)
      max = [ payment_request.max_installments, payment_request.amount_cents ].min
      (1..max).map do |n|
        new(amount_cents: payment_request.amount_cents, installments: n,
            interest_free: payment_request.interest_free_installments)
      end
    end

    # The option the customer picked, or an error the API can return.
    def self.find!(payment_request, installments)
      raise CardNotAccepted if payment_request.max_installments.zero?

      number = Integer(installments.to_s, 10, exception: false)
      options(payment_request).find { |plan| plan.installments == number } || raise(InvalidInstallments.new(param: "installments"))
    end

    def amounts
      @amounts ||= if interest_free
        base, extra = amount_cents.divmod(installments)
        [ base + extra ] + [ base ] * (installments - 1)
      else
        [ equal_installment ] * installments
      end
    end

    def total_cents = amounts.sum
    def interest_cents = total_cents - amount_cents

    def as_json(*)
      {
        installments: installments,
        first_installment_cents: amounts.first,
        installment_cents: amounts.last,
        total_cents: total_cents,
        interest_cents: interest_cents,
        interest_free: interest_cents.zero?
      }
    end

    private

    # P * i / (1 - (1 + i)^-n), rounded up to the cent so the interest is never negative.
    def equal_installment
      rate = Rational(Terms::MONTHLY_RATE_BPS, 10_000)
      (amount_cents * rate / (1 - (1 + rate)**-installments)).ceil
    end
  end
end
