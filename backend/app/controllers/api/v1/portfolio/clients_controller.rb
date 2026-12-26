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
          client = find_client(params[:id])
          AdminAuditEvent.record!(admin: current_user, action: "client.view", subject: client)
          render_profile(client)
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
      end
    end
  end
end
