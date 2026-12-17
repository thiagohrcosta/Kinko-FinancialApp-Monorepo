module Api
  module V1
    # Public data for the hosted checkout page (/pay/<code> in the web app).
    # The payment code is the only credential: it is unguessable (100 random
    # bits plus an HMAC checksum), and only people the merchant sent it to
    # have it. Paying a live charge still goes through the authenticated
    # POST /payment_requests/:code/pay.
    class CheckoutController < ApplicationController
      include GatewayErrorRendering

      # GET /api/v1/checkout/:code
      def show
        render json: checkout_json(find_by_code)
      end

      # POST /api/v1/checkout/:code/simulate  (test mode charges only)
      # Lets the hosted checkout of a test charge be "paid" without a Kinko
      # account, so a merchant can test its redirect and webhook handling.
      def simulate
        paid = Payments::SimulatePayment.new.call(payment_request: find_by_code)
        render json: checkout_json(paid)
      end

      private

      def find_by_code
        PaymentRequest.includes(merchant_account: :user).find_by!(code: Payments::PaymentCode.normalize!(params[:code]))
      end

      def checkout_json(record)
        {
          object: "checkout",
          code: record.code,
          livemode: record.livemode,
          status: record.effective_status,
          amount_cents: record.amount_cents,
          currency: record.currency,
          description: record.description,
          expires_at: record.expires_at.iso8601,
          paid_at: record.paid_at&.iso8601,
          merchant: { name: record.merchant_display_name, sector: record.merchant_user.business_sector },
          success_redirect_url: record.success_redirect_url,
          cancel_redirect_url: record.cancel_redirect_url
        }
      end
    end
  end
end
