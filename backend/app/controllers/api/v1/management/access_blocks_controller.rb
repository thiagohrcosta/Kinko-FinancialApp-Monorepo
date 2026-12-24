module Api
  module V1
    module Management
      # Logins, not bank accounts (see Staff::AccessControl).
      class AccessBlocksController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        # GET /api/v1/management/access_blocks
        def index
          users = User.where.not(access_blocked_at: nil).order(access_blocked_at: :desc).limit(200)
          render json: { data: users.map { |u| user_json(u) } }
        end

        # POST /api/v1/management/access_blocks { user_id, reason }
        def create
          user = User.find(params.require(:user_id))
          render json: user_json(service.block(user: user, by: current_user, reason: params[:reason])), status: :created
        end

        # DELETE /api/v1/management/access_blocks/:id { reason } (:id is the user)
        def destroy
          render json: user_json(service.unblock(user: User.find(params[:id]), by: current_user, reason: params[:reason]))
        end

        # POST /api/v1/management/access_block_requests/:id/approve { reason? }
        def approve
          render json: service.approve(request: find_request, by: current_user, reason: params[:reason]).as_staff_json
        end

        # POST /api/v1/management/access_block_requests/:id/reject { reason }
        def reject
          render json: service.reject(request: find_request, by: current_user, reason: params[:reason]).as_staff_json
        end

        private

        def service = Staff::AccessControl.new
        def find_request = AccessBlockRequest.find_by!(public_id: params[:id])

        def user_json(user)
          { id: user.id, name: user.display_name, role: user.role, blocked: user.access_blocked?,
            blocked_at: user.access_blocked_at&.iso8601, reason: user.access_blocked_reason }
        end
      end
    end
  end
end
