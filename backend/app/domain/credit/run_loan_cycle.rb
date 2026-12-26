module Credit
  # Automatic debit of a loan: every installment that is due, oldest first,
  # while the client's own money covers it. Retried on every run of CreditDailyJob.
  class RunLoanCycle
    def call(loan:, today: Date.current)
      loan.unpaid_installments.select { |i| i.due_on <= today }.each do |installment|
        PayLoan.new.installment(loan: loan, number: installment.number, today: today)
      end
    rescue Payments::InsufficientFunds
      nil
    end
  end
end
