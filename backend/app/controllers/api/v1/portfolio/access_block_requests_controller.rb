module Api
  module V1
    module Portfolio
      # A request only: a general manager is who blocks (Management::AccessBlockApprovalsController).
      class AccessBlockRequestsController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/clients/:client_id/access_block_requests { reason }
        def create
          request = Staff::AccessControl.new.request_block(client: find_client, by: current_user, reason: params[:reason])
          render json: request.as_staff_json, status: :created
        end
      end
    end
  end
end
