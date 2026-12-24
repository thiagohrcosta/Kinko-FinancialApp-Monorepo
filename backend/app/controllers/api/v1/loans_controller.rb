module Api
  module V1
    # The customer's own loans. Every cost is in the answer before they accept.
    class LoansController < ApplicationController
      include Authenticatable
      include GatewayErrorRendering

      # GET /api/v1/loans
      def index
        loans = own_loans.includes(:installments, :ledger_account).order(id: :desc)
        render json: { terms: Credit::LoanTerms.as_json, balance_cents: current_user.primary_account.balance_cents,
                       data: loans.map(&:as_customer_json) }
      end

      # GET /api/v1/loans/:id
      def show
        loan = find_loan
        render json: loan.as_customer_json.merge(schedule: schedule(loan), balance_cents: current_user.primary_account.balance_cents)
      end

      # POST /api/v1/loans { kind, amount_cents, months, purpose }
      def create
        loan = Credit::Loans.new.request(client: current_user, kind: params.require(:kind), amount_cents: params.require(:amount_cents),
                                         months: params.require(:months), purpose: params.require(:purpose))
        render json: loan.as_customer_json, status: :created
      end

      # PATCH /api/v1/loans/:id { autopay }
      def update
        loan = find_loan
        raise Credit::LoanNotOpen unless loan.active?

        loan.update!(autopay: autopay_param)
        render json: loan.as_customer_json
      end

      # POST /api/v1/loans/:id/accept { autopay? }
      def accept
        render json: Credit::Loans.new.accept(loan: find_loan, autopay: params.key?(:autopay) && autopay_param).as_customer_json
      end

      # POST /api/v1/loans/:id/refuse
      def refuse
        render json: Credit::Loans.new.refuse(loan: find_loan).as_customer_json
      end

      # POST /api/v1/loans/:id/installments/:number/pay (paying twice charges once)
      def pay_installment
        render json: Credit::PayLoan.new.installment(loan: find_loan, number: params[:number].to_i).as_customer_json
      end

      # POST /api/v1/loans/:id/pay_off
      def pay_off
        render json: Credit::PayLoan.new.pay_off(loan: find_loan).as_customer_json
      end

      private

      def own_loans = Loan.where(checking_account: current_user.accounts.checking)
      def find_loan = own_loans.find_by!(public_id: params[:id])

      def autopay_param
        return params[:autopay] if [ true, false ].include?(params[:autopay])

        raise Payments::InvalidParams.new("autopay must be true or false", param: "autopay")
      end

      # Before accepting there are no installments yet: what they would be today.
      def schedule(loan)
        return if loan.installments.any?

        loan.plan.parts.map do |part|
          { number: part.number, due_on: (Date.current >> part.number).iso8601, principal_cents: part.principal_cents,
            interest_cents: part.interest_cents, amount_cents: part.amount_cents }
        end
      end
    end
  end
end
