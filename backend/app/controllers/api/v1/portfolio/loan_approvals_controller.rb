module Api
  module V1
    module Portfolio
      class LoanApprovalsController < ApplicationController
        include StaffLoanScoped

        # POST /api/v1/portfolio/loans/:loan_id/approval
        def create
          render json: ::Credit::Loans.new.approve(loan: find_loan, staff: current_user).as_staff_json
        end
      end
    end
  end
end
