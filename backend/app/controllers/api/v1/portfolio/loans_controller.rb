module Api
  module V1
    module Portfolio
      class LoansController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/clients/:client_id/loans { kind, amount_cents, months, purpose }
        # Only account managers propose, so that a general manager never approves their own proposal.
        def create
          raise Staff::NotAllowed, "Only the client's account manager can offer a loan" unless current_user.account_manager?

          loan = service.offer(manager: current_user, client: find_client(params[:client_id]), kind: params.require(:kind),
                               amount_cents: params.require(:amount_cents), months: params.require(:months), purpose: params.require(:purpose))
          render json: loan.as_staff_json, status: :created
        end

        # POST /api/v1/portfolio/loans/:id/approve
        def approve
          render json: service.approve(loan: find_loan, staff: current_user).as_staff_json
        end

        # POST /api/v1/portfolio/loans/:id/decline { reason }
        def decline
          render json: service.decline(loan: find_loan, staff: current_user, reason: Staff::Decision.reason!(params[:reason])).as_staff_json
        end

        private

        def service = ::Credit::Loans.new

        # Employees are customers too, but in nobody's portfolio: a general
        # manager also answers their requests (never their own).
        def find_loan
          loans = current_user.general_manager? ? Loan.all : Loan.where(id: Loan.of(visible_clients).select(:id))
          loans.find_by!(public_id: params[:id])
        end
      end
    end
  end
end
