module Api
  module V1
    # The customer's own loans. Every cost is in the answer before they accept.
    class LoansController < ApplicationController
      include LoanScoped

      # GET /api/v1/loans
      def index
        loans = own_loans.includes(:installments, :ledger_account).order(id: :desc)
        render json: { terms: Credit::LoanTerms.as_json, balance_cents: current_user.primary_account.balance_cents,
                       data: loans.map(&:as_customer_json) }
      end

      # GET /api/v1/loans/:id
      def show
        loan = find_loan(params[:id])
        render json: loan.as_customer_json.merge(schedule: schedule(loan), terms: Credit::LoanTerms.as_json,
                                                   balance_cents: current_user.primary_account.balance_cents)
      end

      # POST /api/v1/loans { kind, amount_cents, months, purpose }
      def create
        loan = Credit::Loans.new.request(client: current_user, kind: params.require(:kind), amount_cents: params.require(:amount_cents),
                                         months: params.require(:months), purpose: params.require(:purpose))
        render json: loan.as_customer_json, status: :created
      end

      # PATCH /api/v1/loans/:id { autopay }
      def update
        loan = find_loan(params[:id])
        raise Credit::LoanNotOpen unless loan.active?

        loan.update!(autopay: autopay_param)
        render json: loan.as_customer_json
      end

      private

      # Before accepting there are no installments yet: what they would be today.
      def schedule(loan)
        return unless loan.open_proposal?

        loan.plan.parts.map do |part|
          { number: part.number, due_on: (Date.current >> part.number).iso8601, principal_cents: part.principal_cents,
            interest_cents: part.interest_cents, amount_cents: part.amount_cents }
        end
      end
    end
  end
end
