module Api
  module V1
    module Merchant
      class ApiKeysController < ApplicationController
        include MerchantAuthenticatable
        merchant_session_only!

        # GET /api/v1/merchant/api_keys
        def index
          render json: current_merchant.merchant_api_keys.order(created_at: :desc)
        end

        # POST /api/v1/merchant/api_keys  { name, livemode? }
        # livemode: false issues a test key (kinko_sk_test_…).
        # The plain key is only ever returned here.
        def create
          key = MerchantApiKey.issue!(user: current_merchant, name: params.require(:name).to_s.strip,
                                      livemode: ActiveModel::Type::Boolean.new.cast(params.fetch(:livemode, true)) != false)
          render json: key.as_json.merge(secret: key.plain_token), status: :created
        end

        # DELETE /api/v1/merchant/api_keys/:id  (revokes; the row is kept for audit)
        def destroy
          key = current_merchant.merchant_api_keys.find(params[:id])
          key.revoke!
          render json: key
        end
      end
    end
  end
end
