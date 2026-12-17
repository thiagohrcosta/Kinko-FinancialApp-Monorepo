module Api
  module V1
    module Merchant
      # The merchant's single webhook endpoint (singular resource).
      #
      # The plain signing secret is only returned when the endpoint is created
      # and when it is rotated. Every other response shows it masked.
      class WebhookEndpointsController < ApplicationController
        include MerchantAuthenticatable
        merchant_session_only!

        # GET /api/v1/merchant/webhook_endpoint
        def show
          endpoint = current_merchant.webhook_endpoint
          return render json: { endpoint: nil, deliveries: [] } unless endpoint

          deliveries = endpoint.deliveries.order(created_at: :desc, id: :desc).limit(20)
          render json: { endpoint: endpoint.as_json, deliveries: deliveries.map(&:as_json) }
        end

        # PUT /api/v1/merchant/webhook_endpoint  { url }
        def update
          endpoint = current_merchant.webhook_endpoint || current_merchant.build_webhook_endpoint
          created = endpoint.new_record?
          endpoint.assign_attributes(url: params.require(:url).to_s.strip, active: true)
          endpoint.save!
          render json: { endpoint: created ? endpoint.as_json_with_secret : endpoint.as_json }
        end

        # POST /api/v1/merchant/webhook_endpoint/rotate_secret
        # The previous secret keeps signing deliveries for 24 h.
        def rotate_secret
          endpoint = current_merchant.webhook_endpoint
          raise ActiveRecord::RecordNotFound.new("Webhook endpoint not found", "WebhookEndpoint") unless endpoint

          endpoint.rotate_secret!
          render json: { endpoint: endpoint.as_json_with_secret }
        end

        # DELETE /api/v1/merchant/webhook_endpoint  (disables delivery)
        def destroy
          current_merchant.webhook_endpoint&.update!(active: false)
          head :no_content
        end
      end
    end
  end
end
