module Api
  module V1
    module Portfolio
      class ClientsController < ApplicationController
        include ManagerAuthenticatable

        PER_PAGE = 25
        FILTERS = %w[all overdue blocked no_card unassigned].freeze

        # GET /api/v1/portfolio/clients?q=&filter=&manager_id=&page=
        def index
          raise Payments::InvalidParams.new("filter must be one of #{FILTERS.join(', ')}", param: "filter") unless FILTERS.include?(filter)

          scope = search(filtered(visible_clients))
          scope = scope.where(account_manager_id: params[:manager_id]) if params[:manager_id].present? && current_user.general_manager?
          page = params.fetch(:page, 1).to_i.clamp(1, 10_000)
          clients = scope.includes(:account_manager).order(:full_name, :id).offset((page - 1) * PER_PAGE).limit(PER_PAGE).to_a
          shown = User.where(id: clients.map(&:id))
          finances = Staff::ClientFinances.new(shown)
          delinquency = Staff::Delinquency.new(shown)

          render json: { data: clients.map { |c| row(c, finances[c.id], delinquency[c.id]) }, page: page, per_page: PER_PAGE, total: scope.count }
        end

        # GET /api/v1/portfolio/clients/:id
        def show
          client = find_client
          AdminAuditEvent.record!(admin: current_user, action: "client.view", subject: client)
          render json: Staff::ClientProfile.new(client, viewer: current_user).as_json
        end

        # PATCH /api/v1/portfolio/clients/:id/limits { card_limit_cents, overdraft_limit_cents, reason }
        def limits
          card = find_client.credit_card || raise(::Credit::NoCreditCard)
          ::Credit::ManagerDecisions.new.change_limits(
            card: card, staff: current_user, card_limit_cents: params.require(:card_limit_cents),
            overdraft_limit_cents: params.require(:overdraft_limit_cents), reason: Staff::Decision.reason!(params[:reason])
          )
          render_profile
        end

        # POST /api/v1/portfolio/clients/:id/application/approve
        # Above the account manager's authority it becomes a proposal (escalated).
        def approve_application
          ::Credit::ManagerDecisions.new.approve_application(
            application: pending_application, staff: current_user, card_limit_cents: params.require(:card_limit_cents),
            overdraft_limit_cents: params.require(:overdraft_limit_cents), reason: params[:reason]
          )
          render_profile
        end

        # POST /api/v1/portfolio/clients/:id/application/decline { reason }
        def decline_application
          ::Credit::ManagerDecisions.new.decline_application(application: pending_application, staff: current_user, reason: Staff::Decision.reason!(params[:reason]))
          render_profile
        end

        # POST /api/v1/portfolio/clients/:id/interactions { kind, body, follow_up_on?, promised_cents? }
        def add_interaction
          interaction = find_client.client_interactions.create!(author: current_user, **interaction_params)
          render json: interaction.as_staff_json, status: :created
        end

        # POST /api/v1/portfolio/clients/:id/access_block_requests { reason }
        # A request only: Management::AccessBlocksController is what blocks.
        def request_access_block
          request = Staff::AccessControl.new.request_block(client: find_client, by: current_user, reason: params[:reason])
          render json: request.as_staff_json, status: :created
        end

        private

        def filter = params.fetch(:filter, "all")

        def filtered(scope)
          case filter
          when "overdue" then scope.where(id: Staff::Delinquency.new(scope).client_ids)
          when "blocked" then scope.where.not(access_blocked_at: nil)
          when "no_card" then scope.where.not(id: CreditCard.joins(:checking_account).select("accounts.user_id"))
          when "unassigned" then scope.where(account_manager_id: nil)
          else scope
          end
        end

        def search(scope)
          return scope if params[:q].blank?

          term = "%#{User.sanitize_sql_like(params[:q].to_s.strip)}%"
          scope.where("users.full_name ILIKE :term OR users.business_name ILIKE :term OR users.email ILIKE :term", term: term)
        end

        def row(client, money, late)
          { id: client.id, name: client.display_name, user_type: client.user_type, access_blocked: client.access_blocked?,
            manager: client.account_manager && { id: client.account_manager_id, name: client.account_manager.full_name },
            balance_cents: money.deposits_cents - money.overdraft_cents, credit_cents: money.credit_cents,
            overdue_cents: late&.amount_cents || 0, days_late: late&.days_late || 0, client_since: client.created_at.iso8601 }
        end

        def pending_application
          find_client.credit_applications.find_by!(status: "pending")
        end

        def render_profile
          render json: Staff::ClientProfile.new(find_client, viewer: current_user).as_json
        end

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
