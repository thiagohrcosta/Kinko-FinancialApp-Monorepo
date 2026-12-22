module Api
  module V1
    module Merchant
      # Payouts from the merchant's balance to another Kinko account.
      class PayoutsController < ApplicationController
        include MerchantAuthenticatable
        include MerchantMetadata

        # GET /api/v1/merchant/payouts/:id
        def show
          payout = Payout.where(merchant_account: current_merchant.accounts, livemode: livemode)
                         .find_by!(public_id: params[:id])
          render json: payout.as_merchant_json
        end

        # POST /api/v1/merchant/payouts
        #   { destination_account_uuid, amount_cents, description, external_reference?, metadata? }
        #   Header Idempotency-Key (required): a retry returns the original payout.
        def create
          result = Payments::CreatePayout.new.call(
            merchant: current_merchant,
            destination_account_uuid: params.require(:destination_account_uuid),
            amount_cents: params.require(:amount_cents),
            description: params.require(:description),
            external_reference: params[:external_reference],
            metadata: metadata_param,
            livemode: livemode,
            idempotency_key: required_idempotency_key,
            api_key: current_api_key
          )
          render json: result.payout.as_merchant_json, status: result.created ? :created : :ok
        end

        private

        def required_idempotency_key
          request.headers["Idempotency-Key"].presence || raise(ActionController::ParameterMissing.new("Idempotency-Key"))
        end
      end
    end
  end
end
