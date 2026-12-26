module Api
  module V1
    module Portfolio
      class LimitsController < ApplicationController
        include ManagerAuthenticatable

        # PATCH /api/v1/portfolio/clients/:client_id/limits { card_limit_cents, overdraft_limit_cents, reason }
        def update
          client = find_client
          ::Credit::ManagerDecisions.new.change_limits(
            card: client.credit_card || raise(::Credit::NoCreditCard), staff: current_user,
            card_limit_cents: params.require(:card_limit_cents), overdraft_limit_cents: params.require(:overdraft_limit_cents),
            reason: Staff::Decision.reason!(params[:reason])
          )
          render_profile(client.reload)
        end
      end
    end
  end
end
