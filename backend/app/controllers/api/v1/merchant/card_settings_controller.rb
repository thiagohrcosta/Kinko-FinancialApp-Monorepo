module Api
  module V1
    module Merchant
      # The store's defaults for the Kinko credit card. A charge can override
      # them with max_installments and interest_free_installments.
      class CardSettingsController < ApplicationController
        include MerchantAuthenticatable
        merchant_session_only!

        def show
          render json: settings
        end

        # PATCH { max_installments: 0..12 (0 turns the card off), interest_free_installments }
        def update
          max = Integer(params.require(:max_installments).to_s, 10, exception: false)
          unless max&.between?(0, Credit::Terms::MAX_INSTALLMENTS)
            raise Payments::InvalidParams.new("max_installments must be an integer from 0 to 12", param: "max_installments")
          end
          interest_free = params.fetch(:interest_free_installments, current_merchant.card_interest_free)
          unless [ true, false ].include?(interest_free)
            raise Payments::InvalidParams.new("interest_free_installments must be true or false", param: "interest_free_installments")
          end

          current_merchant.update!(card_max_installments: max, card_interest_free: interest_free)
          render json: settings
        end

        private

        def settings
          { object: "card_settings", max_installments: current_merchant.card_max_installments,
            interest_free_installments: current_merchant.card_interest_free, fee_bps: Credit::Terms::MERCHANT_FEE_BPS }
        end
      end
    end
  end
end
