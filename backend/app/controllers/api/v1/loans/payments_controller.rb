module Api
  module V1
    module Loans
      class PaymentsController < ApplicationController
        include LoanScoped

        # POST /api/v1/loans/:loan_id/installments/:installment_number/payment { expected_cents? }
        # Paying twice charges once.
        def create
          loan = ::Credit::PayLoan.new.installment(loan: find_loan, number: params[:installment_number].to_i, expected_cents: expected_cents)
          render json: loan.as_customer_json
        end
      end
    end
  end
end
