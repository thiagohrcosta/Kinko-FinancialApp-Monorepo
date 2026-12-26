module Api
  module V1
    module Portfolio
      class InteractionCompletionsController < ApplicationController
        include ManagerAuthenticatable

        # POST /api/v1/portfolio/interactions/:interaction_id/completion
        def create
          interaction = ClientInteraction.where(client: visible_clients).where.not(follow_up_on: nil).find(params[:interaction_id])
          interaction.update!(follow_up_done_at: Time.current) unless interaction.follow_up_done_at
          render json: interaction.as_staff_json
        end
      end
    end
  end
end
