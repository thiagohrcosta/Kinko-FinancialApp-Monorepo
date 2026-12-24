module Api
  module V1
    # The Kinko app's side of a card payment: shows the single-use code, then
    # asks the card's owner to authorize. Only the owner's session gets here.
    class CardAuthorizationsController < ApplicationController
      include Authenticatable
      include GatewayErrorRendering

      # GET /api/v1/card_authorizations: those waiting for the customer now.
      def index
        card = current_user.credit_card
        live = card ? card.authorizations.live.includes(payment_request: { merchant_account: :user }).order(id: :desc) : []
        render json: { has_card: card.present?, data: live.map { |a| authorization_json(a) } }
      end

      def approve
        authorization = Credit::DecideAuthorization.new.approve(authorization: find_authorization)
        render json: authorization_json(authorization)
      end

      def deny
        authorization = Credit::DecideAuthorization.new.deny(authorization: find_authorization)
        render json: authorization_json(authorization)
      end

      private

      def find_authorization
        card = current_user.credit_card || raise(ActiveRecord::RecordNotFound)
        card.authorizations.find_by!(public_id: params[:id])
      end

      def authorization_json(authorization)
        charge = authorization.payment_request
        plan = authorization.plan
        waiting = authorization.awaiting_code? && !authorization.timed_out?
        {
          id: authorization.public_id, status: authorization.effective_status,
          code: (authorization.code if waiting), code_expires_at: authorization.code_expires_at.iso8601,
          approval_expires_at: authorization.approval_expires_at&.iso8601,
          merchant_name: charge.merchant_display_name, description: charge.description, currency: charge.currency,
          amount_cents: charge.amount_cents, plan: plan.as_json,
          available_cents: authorization.credit_card.available_cents,
          within_limit: authorization.approved? || plan.total_cents <= authorization.credit_card.available_cents,
          terms: Credit::Terms.as_json
        }
      end
    end
  end
end
