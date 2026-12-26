module Api
  module V1
    module Management
      class AssignmentsController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        # POST /api/v1/management/assignments { client_ids: [], manager_id: id, or null for nobody }
        def create
          # Missing is not null: a client's bug must not empty a portfolio.
          raise ::Payments::InvalidParams.new("manager_id is required; send null to leave them without a manager", param: "manager_id") unless params.key?(:manager_id)

          manager = User.find(params[:manager_id]) if params[:manager_id].present?
          clients = ::Staff::Team.new.assign(client_ids: params.require(:client_ids), manager: manager, by: current_user)
          render json: { assigned: clients.size, manager_id: manager&.id }
        end
      end
    end
  end
end
