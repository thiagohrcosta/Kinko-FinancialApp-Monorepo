module Api
  module V1
    module Loans
      class PayoffsController < ApplicationController
        include LoanScoped

        # POST /api/v1/loans/:loan_id/payoff { expected_cents? }
        def create
          render json: ::Credit::PayLoan.new.pay_off(loan: find_loan, expected_cents: expected_cents).as_customer_json
        end
      end
    end
  end
end
