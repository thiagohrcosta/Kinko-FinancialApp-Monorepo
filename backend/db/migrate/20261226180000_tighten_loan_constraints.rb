# The database guards what the loan code already promises.
class TightenLoanConstraints < ActiveRecord::Migration[8.1]
  def change
    add_check_constraint :loans, "(status = 'paid') = (paid_at IS NOT NULL)", name: "loans_paid_has_date"
    add_check_constraint :loan_installments, "number > 0", name: "loan_installments_number_positive"
    add_check_constraint :loan_installments, "interest_paid_cents >= 0 AND late_charges_cents >= 0", name: "loan_installments_paid_amounts_valid"
    add_check_constraint :credit_applications,
                         "(escalated_at IS NULL) = (escalated_by_id IS NULL) AND (escalated_at IS NULL) = (proposed_card_limit_cents IS NULL) " \
                         "AND (escalated_at IS NULL) = (proposed_overdraft_limit_cents IS NULL)", name: "credit_applications_escalation_complete"
  end
end
