# When each part of a loan is due. Paid once, from the client's own money.
class LoanInstallment < ApplicationRecord
  belongs_to :loan, inverse_of: :installments

  def paid? = paid_at.present?
  def amount_cents = principal_cents + interest_cents
  def overdue?(today = Date.current) = !paid? && due_on < today
  # Its month runs from the due date of the installment before it.
  def started?(today = Date.current) = number == 1 || loan.installments[number - 2].due_on < today
  def days_late(today = Date.current) = overdue?(today) ? (today - due_on).to_i : 0

  # The same terms as an invoice: 2% once, then 1% a month by the day, only on
  # the principal (never on interest or on the fee).
  def late_charges(today = Date.current)
    return 0 unless overdue?(today)

    Credit::Terms.share(amount_cents, Credit::Terms::LATE_FEE_BPS) +
      principal_cents * Credit::Terms::MONTHLY_RATE_BPS * days_late(today) / Credit::Terms::DAILY_DIVISOR
  end

  def amount_due_cents(today = Date.current) = amount_cents + late_charges(today)

  def as_customer_json
    { number: number, due_on: due_on.iso8601, principal_cents: principal_cents, interest_cents: interest_cents,
      amount_cents: amount_cents, paid_at: paid_at&.iso8601,
      late_charges_cents: paid? ? late_charges_cents : late_charges,
      paid_cents: (principal_cents + interest_paid_cents + late_charges_cents if paid?),
      status: if paid? then "paid" else overdue? ? "overdue" : "open" end }
  end
end
