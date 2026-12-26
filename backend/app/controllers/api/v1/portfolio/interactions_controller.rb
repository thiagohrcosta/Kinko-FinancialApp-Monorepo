module Api
  module V1
    module Portfolio
      class InteractionsController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/clients/:client_id/interactions { kind, body, follow_up_on?, promised_cents? }
        def create
          interaction = find_client.client_interactions.create!(author: current_user, **interaction_params)
          render json: interaction.as_staff_json, status: :created
        end

        private

        def interaction_params
          { kind: params.require(:kind), body: params.require(:body), follow_up_on: parse_date(params[:follow_up_on]),
            promised_cents: params[:promised_cents].presence }
        end

        def parse_date(raw)
          raw.present? ? Date.iso8601(raw.to_s) : nil
        rescue Date::Error
          raise Payments::InvalidParams.new("follow_up_on must be a date (YYYY-MM-DD)", param: "follow_up_on")
        end
      end
    end
  end
end
