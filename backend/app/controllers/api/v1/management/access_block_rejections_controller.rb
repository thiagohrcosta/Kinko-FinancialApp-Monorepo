module Api
  module V1
    module Management
      class AccessBlockRejectionsController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        # POST /api/v1/management/access_block_requests/:access_block_request_id/rejection { reason }
        def create
          request = AccessBlockRequest.find_by!(public_id: params[:access_block_request_id])
          render json: Staff::AccessControl.new.reject(request: request, by: current_user, reason: params[:reason]).as_staff_json
        end
      end
    end
  end
end
