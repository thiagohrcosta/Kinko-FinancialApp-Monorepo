module Api
  module V1
    module Loans
      class RefusalsController < ApplicationController
        include LoanScoped

        # POST /api/v1/loans/:loan_id/refusal (also cancels a request)
        def create
          render json: ::Credit::Loans.new.refuse(loan: find_loan).as_customer_json
        end
      end
    end
  end
end
