module Api
  module V1
    module Merchant
      # Charges, for API integrations (Kinko API key) and the merchant dashboard (JWT).
      class PaymentRequestsController < ApplicationController
        include MerchantAuthenticatable

        MAX_LIMIT = 100

        # GET /api/v1/merchant/payment_requests?status=paid&limit=20&offset=0&updated_since=<ISO 8601>
        def index
          scope = charges.includes(:refunds, payer_account: :user).order(created_at: :desc, id: :desc)
          scope = filter_status(scope, params[:status]) if params[:status].present?
          scope = scope.where(updated_at: parse_time(:updated_since)..) if params[:updated_since].present?
          limit = params.fetch(:limit, 20).to_i.clamp(1, MAX_LIMIT)
          offset = [ params[:offset].to_i, 0 ].max

          render json: { object: "list", data: scope.limit(limit).offset(offset).map(&:as_merchant_json),
                         limit: limit, offset: offset }
        end

        # GET /api/v1/merchant/payment_requests/:id
        def show
          render json: find_request.as_merchant_json
        end

        # POST /api/v1/merchant/payment_requests
        #   { amount_cents, description, external_reference?, expires_in?, metadata?, success_url?, cancel_url? }
        #   Header Idempotency-Key (recommended): a retry returns the original charge.
        def create
          result = Payments::CreatePaymentRequest.new.call(
            merchant: current_merchant,
            amount_cents: params.require(:amount_cents),
            description: params.require(:description),
            external_reference: params[:external_reference],
            expires_in: params[:expires_in],
            metadata: metadata_param,
            success_url: params[:success_url],
            cancel_url: params[:cancel_url],
            livemode: livemode,
            idempotency_key: request.headers["Idempotency-Key"].presence,
            api_key: current_api_key
          )
          render json: result.payment_request.as_merchant_json, status: result.created ? :created : :ok
        end

        # POST /api/v1/merchant/payment_requests/:id/cancel
        def cancel
          render json: Payments::CancelPaymentRequest.new.call(payment_request: find_request).as_merchant_json
        end

        # POST /api/v1/merchant/payment_requests/:id/simulate_payment  (test mode only)
        def simulate_payment
          render json: Payments::SimulatePayment.new.call(payment_request: find_request).as_merchant_json
        end

        private

        def charges
          PaymentRequest.where(merchant_account: current_merchant.accounts, livemode: livemode)
        end

        def find_request
          charges.find_by!(public_id: params[:id])
        end

        def filter_status(scope, status)
          now = Time.current
          case status
          when "expired" then scope.where(status: "expired").or(scope.where(status: "pending", expires_at: ..now))
          when "pending" then scope.where(status: "pending").where("expires_at > ?", now)
          when *PaymentRequest::STATUSES then scope.where(status: status)
          else raise Payments::InvalidParams.new("status must be one of #{PaymentRequest::STATUSES.join(', ')}", param: "status")
          end
        end

        def parse_time(param)
          Time.iso8601(params[param].to_s)
        rescue ArgumentError
          raise Payments::InvalidParams.new("#{param} must be an ISO 8601 time", param: param.to_s)
        end

        # Free-form string key/values for the merchant's own use (max 20 keys).
        def metadata_param
          raw = params[:metadata]
          return {} if raw.blank?
          raise Payments::InvalidParams.new("metadata must be an object", param: "metadata") unless raw.respond_to?(:to_unsafe_h)

          hash = raw.to_unsafe_h.transform_values(&:to_s)
          raise Payments::InvalidParams.new("metadata accepts at most 20 keys", param: "metadata") if hash.size > 20

          hash.to_h { |k, v| [ k.to_s.first(40), v.first(500) ] }
        end
      end
    end
  end
end
