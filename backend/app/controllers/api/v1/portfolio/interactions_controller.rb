module Api
  module V1
    module Portfolio
      class InteractionsController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/interactions/:id/complete
        def complete
          interaction = ClientInteraction.open_follow_ups.where(client: visible_clients).find(params[:id])
          interaction.update!(follow_up_done_at: Time.current)
          render json: interaction.as_staff_json
        end
      end
    end
  end
end
