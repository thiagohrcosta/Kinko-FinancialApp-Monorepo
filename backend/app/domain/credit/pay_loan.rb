module Credit
  # Pays a loan from the client's checking account: one movement for the
  # principal (to the loan) and one for interest and late charges (to Kinko).
  # Only with the client's own money: a loan is never paid with the overdraft.
  class PayLoan
    Part = Data.define(:installment, :interest_cents, :late_cents) do
      def total_cents = installment.principal_cents + interest_cents + late_cents
    end

    # Overdue installments and the current one in full; later ones without the
    # interest of months that didn't happen.
    def self.payoff_parts(loan, today)
      current = nil
      loan.unpaid_installments.map do |i|
        due_now = i.overdue?(today) || current.nil?
        current ||= i unless i.overdue?(today)
        Part.new(installment: i, interest_cents: due_now ? i.interest_cents : 0, late_cents: i.late_charges(today))
      end
    end

    # Installments are paid in order. Paying one twice changes nothing.
    def installment(loan:, number:, today: Date.current)
      pay(loan) do
        installment = loan.installments.find { |i| i.number == number } || raise(ActiveRecord::RecordNotFound.new("", "LoanInstallment"))
        next [] if installment.paid?
        raise PayEarlierInstallmentFirst if loan.unpaid_installments.first != installment

        [ Part.new(installment: installment, interest_cents: installment.interest_cents, late_cents: installment.late_charges(today)) ]
      end
    end

    def pay_off(loan:, today: Date.current)
      pay(loan) { self.class.payoff_parts(loan, today) }
    end

    private

    def pay(loan)
      loan.with_lock do
        next if loan.paid?
        raise LoanNotOpen unless loan.active?

        loan.installments.reset
        parts = yield
        next if parts.empty?

        settle(loan, parts)
        loan.update!(status: "paid", paid_at: Time.current) if loan.unpaid_installments.empty?
      end
      loan
    end

    def settle(loan, parts)
      id = SecureRandom.uuid
      principal = parts.sum { |p| p.installment.principal_cents }
      charges = parts.sum { |p| p.interest_cents + p.late_cents }
      uuids = [ loan.checking_account.uuid, loan.ledger_account.uuid, Account.revenue.uuid ]

      AccountRepository.with_locked(*uuids) do |checking, debt, revenue|
        raise Payments::InsufficientFunds if checking.balance < principal + charges

        checking.debit!(Ledger.money(principal), transaction_id: id, settles_debt: true, description: description(loan, parts))
        debt.credit!(Ledger.money(principal), transaction_id: id, description: "Loan payment")
        if charges.positive?
          checking.debit!(Ledger.money(charges), transaction_id: "interest:#{id}", settles_debt: true, description: "Loan interest and charges")
          revenue.credit!(Ledger.money(charges), transaction_id: "interest:#{id}", description: "Loan interest and charges")
        end
      end
      parts.each do |p|
        p.installment.update!(paid_at: Time.current, transaction_id: id, interest_paid_cents: p.interest_cents, late_charges_cents: p.late_cents)
      end
    end

    def description(loan, parts)
      return "Loan paid off" if parts.size > 1

      "Loan installment #{parts.first.installment.number} of #{loan.months}"
    end
  end
end
