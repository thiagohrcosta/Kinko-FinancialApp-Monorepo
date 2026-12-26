module Api
  module V1
    module Loans
      class AcceptancesController < ApplicationController
        include LoanScoped

        # POST /api/v1/loans/:loan_id/acceptance { autopay? } (accepting twice pays out once)
        def create
          render json: ::Credit::Loans.new.accept(loan: find_loan, autopay: params.key?(:autopay) && autopay_param).as_customer_json
        end
      end
    end
  end
end
