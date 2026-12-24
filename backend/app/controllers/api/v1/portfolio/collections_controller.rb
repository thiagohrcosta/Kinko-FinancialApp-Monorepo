module Api
  module V1
    module Portfolio
      # Who owes, how much and for how long, worst first.
      class CollectionsController < ApplicationController
        include ManagerAuthenticatable

        LIMIT = 200

        # GET /api/v1/portfolio/collections
        def show
          delinquency = Staff::Delinquency.new(visible_clients)
          rows = delinquency.rows.first(LIMIT)
          clients = User.where(id: rows.map(&:client_id)).includes(:account_manager).index_by(&:id)
          contacts = ClientInteraction.contacts.where(client_id: clients.keys).group(:client_id).maximum(:created_at)
          next_steps = ClientInteraction.open_follow_ups.where(client_id: clients.keys).order(follow_up_on: :desc).index_by(&:client_id)

          render json: {
            total_cents: delinquency.total_cents, clients: delinquency.rows.size, aging: delinquency.aging,
            data: rows.map do |row|
              client = clients.fetch(row.client_id)
              step = next_steps[client.id]
              row.as_json.merge(client_id: client.id, client_name: client.display_name, phone: client.phone_number,
                                manager: client.account_manager&.full_name, last_contact_at: contacts[client.id]&.iso8601,
                                next_step: step && { on: step.follow_up_on.iso8601, promised_cents: step.promised_cents })
            end
          }
        end
      end
    end
  end
end
