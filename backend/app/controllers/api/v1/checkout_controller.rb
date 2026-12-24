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
        paid = Payments::SimulatePayment.new.call(payment_request: find_by_code, installments: params[:installments])
        render json: checkout_json(paid)
      end

      # POST /api/v1/checkout/:code/card_authorizations { account_uuid, installments }
      # Starts a card payment. The customer never types card data: the account
      # number only tells Kinko which app to ask.
      def request_card_authorization
        authorization = Credit::RequestCardAuthorization.new.call(
          payment_request: find_by_code, account_uuid: params.require(:account_uuid), installments: params.require(:installments)
        )
        render json: authorization_json(authorization), status: :created
      end

      # GET /api/v1/checkout/:code/card_authorizations/:id (the page polls it)
      def card_authorization
        render json: authorization_json(find_authorization)
      end

      # POST /api/v1/checkout/:code/card_authorizations/:id/verify { authorization_code }
      def verify_card_authorization
        authorization = Credit::VerifyAuthorizationCode.new.call(authorization: find_authorization,
                                                                 code: params.require(:authorization_code))
        render json: authorization_json(authorization)
      end

      private

      def find_by_code
        PaymentRequest.includes(merchant_account: :user).find_by!(code: Payments::PaymentCode.normalize!(params[:code]))
      end

      def find_authorization
        CardAuthorization.where(payment_request: find_by_code).find_by!(public_id: params[:id])
      end

      # Nothing here identifies the customer or their card limit: whoever has
      # the payment link can see it.
      def authorization_json(authorization)
        {
          object: "card_authorization",
          id: authorization.public_id,
          status: authorization.effective_status,
          code_expires_at: authorization.code_expires_at.iso8601,
          approval_expires_at: authorization.approval_expires_at&.iso8601,
          plan: authorization.plan.as_json
        }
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
          payment_method: record.payment_method,
          installments: record.installments,
          # Empty when the store doesn't accept the Kinko credit card.
          card_options: Credit::InstallmentPlan.options(record).map(&:as_json),
          merchant: { name: record.merchant_display_name, sector: record.merchant_user.business_sector },
          success_redirect_url: record.success_redirect_url,
          cancel_redirect_url: record.cancel_redirect_url
        }
      end
    end
  end
end
