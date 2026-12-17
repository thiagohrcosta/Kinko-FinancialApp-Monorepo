module Api
  module V1
    module Merchant
      # Refunds of a paid charge (full or partial).
      class RefundsController < ApplicationController
        include MerchantAuthenticatable

        # GET /api/v1/merchant/payment_requests/:payment_request_id/refunds
        def index
          render json: { object: "list", data: payment_request.refunds.map(&:as_json) }
        end

        # POST /api/v1/merchant/payment_requests/:payment_request_id/refunds  { amount_cents?, reason? }
        #   No amount_cents: refunds everything not refunded yet.
        #   Header Idempotency-Key (recommended): a retry returns the original refund.
        def create
          result = Payments::CreateRefund.new.call(
            payment_request: payment_request,
            amount_cents: params[:amount_cents],
            reason: params[:reason],
            idempotency_key: request.headers["Idempotency-Key"].presence
          )
          render json: result.refund.as_json, status: result.created ? :created : :ok
        end

        private

        def payment_request
          @payment_request ||= PaymentRequest.where(merchant_account: current_merchant.accounts, livemode: livemode)
                                             .find_by!(public_id: params[:payment_request_id])
        end
      end
    end
  end
end
