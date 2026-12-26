# The loans a manager may decide on. Employees are customers too, but in nobody's
# portfolio: a general manager also answers their requests (never their own).
module StaffLoanScoped
  extend ActiveSupport::Concern
  include ManagerAuthenticatable

  private

  def find_loan
    loans = current_user.general_manager? ? Loan.all : Loan.where(id: Loan.of(visible_clients).select(:id))
    loans.find_by!(public_id: params[:loan_id])
  end
end
