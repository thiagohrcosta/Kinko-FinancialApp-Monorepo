module Api
  module V1
    module Management
      class StaffController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        # GET /api/v1/management/staff?days=30|90|365
        def index
          since = (Date.current - (period_days - 1)).beginning_of_day
          others = User.where(role: %w[general_manager admin]).order(:role, :full_name)
          render json: {
            days: period_days, managers: ::Staff::Performance.new(since: since).rows,
            others: others.map { |u| { id: u.id, name: u.full_name, email: u.email, role: u.role, access_blocked: u.access_blocked? } }
          }
        end

        # POST /api/v1/management/staff { email }: makes a customer an account manager
        def create
          user = User.find_by!(email: params.require(:email).to_s.strip.downcase)
          ::Staff::Team.new.hire(user: user, by: current_user)
          render json: { id: user.id, name: user.full_name, role: user.role }, status: :created
        end

        # DELETE /api/v1/management/staff/:id
        def destroy
          user = User.where(role: "account_manager").find(params[:id])
          ::Staff::Team.new.dismiss(user: user, by: current_user)
          render json: { id: user.id, name: user.full_name, role: user.role }
        end

        # POST /api/v1/management/assignments { client_ids: [], manager_id: id or null }
        def assign
          manager = User.find(params[:manager_id]) if params[:manager_id].present?
          clients = ::Staff::Team.new.assign(client_ids: params.require(:client_ids), manager: manager, by: current_user)
          render json: { assigned: clients.size, manager_id: manager&.id }
        end
      end
    end
  end
end
