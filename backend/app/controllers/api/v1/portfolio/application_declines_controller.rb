module Api
  module V1
    module Portfolio
      class ApplicationDeclinesController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/clients/:client_id/application/decline { reason }
        def create
          client = find_client
          ::Credit::ManagerDecisions.new.decline_application(application: client.credit_applications.find_by!(status: "pending"),
                                                             staff: current_user, reason: Staff::Decision.reason!(params[:reason]))
          render_profile(client.reload)
        end
      end
    end
  end
end
