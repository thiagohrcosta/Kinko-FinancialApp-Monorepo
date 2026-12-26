module Api
  module V1
    module Portfolio
      class ApplicationApprovalsController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/clients/:client_id/application/approval { card_limit_cents, overdraft_limit_cents, reason? }
        # Above the account manager's authority it becomes a proposal (escalated).
        def create
          client = find_client
          ::Credit::ManagerDecisions.new.approve_application(
            application: client.credit_applications.find_by!(status: "pending"), staff: current_user,
            card_limit_cents: params.require(:card_limit_cents), overdraft_limit_cents: params.require(:overdraft_limit_cents), reason: params[:reason]
          )
          render_profile(client.reload)
        end
      end
    end
  end
end
