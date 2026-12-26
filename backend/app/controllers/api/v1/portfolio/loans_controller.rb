module Api
  module V1
    module Portfolio
      class LoansController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/clients/:client_id/loans { kind, amount_cents, months, purpose }
        # Only account managers propose, so that a general manager never approves their own proposal.
        def create
          raise Staff::NotAllowed, "Only the client's account manager can offer a loan" unless current_user.account_manager?

          loan = ::Credit::Loans.new.offer(manager: current_user, client: find_client, kind: params.require(:kind), amount_cents: params.require(:amount_cents),
                                           months: params.require(:months), purpose: params.require(:purpose))
          render json: loan.as_staff_json, status: :created
        end
      end
    end
  end
end
