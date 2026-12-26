module Api
  module V1
    module Management
      class OverviewsController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        # GET /api/v1/management/overview?days=30|90|365
        def show
          render json: Staff::BankOverview.new(days: period_days).as_json
        end
      end
    end
  end
end
