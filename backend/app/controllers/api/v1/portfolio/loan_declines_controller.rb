module Api
  module V1
    module Portfolio
      class LoanDeclinesController < ApplicationController
        include StaffLoanScoped

        # POST /api/v1/portfolio/loans/:loan_id/decline { reason }
        def create
          render json: ::Credit::Loans.new.decline(loan: find_loan, staff: current_user, reason: Staff::Decision.reason!(params[:reason])).as_staff_json
        end
      end
    end
  end
end
