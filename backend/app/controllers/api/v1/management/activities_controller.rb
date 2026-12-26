module Api
  module V1
    module Management
      # The audit log: what every employee saw and changed.
      class ActivitiesController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        PER_PAGE = 50

        # GET /api/v1/management/activity?actor_id=&views=false&before=<id>
        def index
          events = AdminAuditEvent.includes(:admin).order(id: :desc)
          events = events.where(admin_id: params[:actor_id]) if params[:actor_id].present?
          events = events.where("action NOT LIKE '%.view'") if params[:views] == "false"
          events = events.where(id: ...params[:before].to_i) if params[:before].present?
          page = events.limit(PER_PAGE + 1).to_a
          shown = page.first(PER_PAGE)
          clients = clients_of(shown)

          render json: { data: shown.map { |e| event_json(e, clients[client_id(e)]) }, next_before: (shown.last.id if page.size > PER_PAGE) }
        end

        private

        def clients_of(events) = User.where(id: events.filter_map { |e| client_id(e) }.uniq).index_by(&:id)
        def client_id(event) = event.subject_type == "User" ? event.subject_id : event.details["client_id"]

        def event_json(event, about)
          { id: event.id, at: event.created_at.iso8601, actor: event.admin.full_name, action: event.action,
            about: about && { id: about.id, name: about.display_name, client: about.role == "customer" }, reason: event.details["reason"] }
        end
      end
    end
  end
end
