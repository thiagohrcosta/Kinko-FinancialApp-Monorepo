module Api
  module V1
    module Merchant
      # Webhook delivery log and manual redelivery (dashboard session only).
      class WebhookDeliveriesController < ApplicationController
        include MerchantAuthenticatable
        merchant_session_only!

        # POST /api/v1/merchant/webhook_deliveries/:id/redeliver
        # Sends the event again (same event id) as a new delivery.
        def redeliver
          endpoint = current_merchant.webhook_endpoint
          raise ActiveRecord::RecordNotFound.new("Webhook delivery not found", "WebhookDelivery") unless endpoint
          unless endpoint.active?
            raise Payments::InvalidParams.new("Enable the webhook endpoint before resending events", param: "url")
          end

          delivery = endpoint.deliveries.find_by!(public_id: params[:id])
          render json: delivery.redeliver!.as_json, status: :accepted
        end
      end
    end
  end
end
