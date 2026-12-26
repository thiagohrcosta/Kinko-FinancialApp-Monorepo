# The signed-in customer's own loans. Anyone else's is a 404.
module LoanScoped
  extend ActiveSupport::Concern
  include Authenticatable
  include GatewayErrorRendering

  private

  def own_loans = Loan.where(checking_account: current_user.accounts.checking)
  def find_loan(id = params[:loan_id]) = own_loans.find_by!(public_id: id)

  def autopay_param
    return params[:autopay] if [ true, false ].include?(params[:autopay])

    raise Payments::InvalidParams.new("autopay must be true or false", param: "autopay")
  end

  # What the customer read on the screen. Late charges grow every day, so the
  # payment is refused when the amount is no longer that one.
  def expected_cents
    return if params[:expected_cents].nil?

    Integer(params[:expected_cents].to_s, 10, exception: false) ||
      raise(Payments::InvalidParams.new("expected_cents must be an integer", param: "expected_cents"))
  end
end
