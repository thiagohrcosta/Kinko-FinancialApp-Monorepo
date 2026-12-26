module Api
  module V1
    module Portfolio
      # The account manager's day: the portfolio in numbers and what to do next.
      class OverviewsController < ApplicationController
        include ManagerAuthenticatable

        # GET /api/v1/portfolio/overview?days=30|90|365
        def show
          clients = visible_clients
          finances = Staff::ClientFinances.new(clients)
          delinquency = Staff::Delinquency.new(clients)
          total = finances.total

          render json: {
            days: period_days, clients: clients.count, deposits_cents: total.deposits_cents, credit_cents: total.credit_cents,
            overdue_cents: delinquency.total_cents, overdue_clients: delinquency.rows.size,
            authority_cents: ::Credit::Authority::ACCOUNT_MANAGER_CENTS,
            performance: performance(finances, delinquency), work: work(clients), opportunities: opportunities(clients, finances)
          }
        end

        private

        def performance(finances, delinquency)
          return unless current_user.account_manager?

          since = (Date.current - (period_days - 1)).beginning_of_day
          Staff::Performance.new(since: since, managers: User.where(id: current_user.id), finances: finances, delinquency: delinquency)
                            .rows.first.slice(:contracts, :loans, :loan_volume_cents, :cards, :card_volume_cents, :contacts)
        end

        def work(clients)
          loans = Loan.of(clients)
          {
            applications: CreditApplication.where(status: "pending", escalated_at: nil, user: clients).includes(:user).order(:created_at).limit(20)
                                           .map { |a| item(a.user).merge(created_at: a.created_at.iso8601) },
            loan_requests: loans.where(status: "requested").includes(checking_account: :user).order(:created_at).limit(20)
                                .map { |l| item(l.client).merge(amount_cents: l.principal_cents, created_at: l.created_at.iso8601) },
            follow_ups: ClientInteraction.open_follow_ups.where(client: clients, follow_up_on: ..Date.current).includes(:client)
                                         .order(:follow_up_on).limit(20)
                                         .map { |i| item(i.client).merge(id: i.id, body: i.body, follow_up_on: i.follow_up_on.iso8601, promised_cents: i.promised_cents) },
            offers_waiting: loans.awaiting_client.count,
            waiting_for_general_manager: loans.where(status: "pending_approval").count +
                                         CreditApplication.where(status: "pending", user: clients).where.not(escalated_at: nil).count +
                                         AccessBlockRequest.pending.where(user: clients).count
          }
        end

        # Clients who keep money at Kinko and have no credit product.
        def opportunities(clients, finances)
          with_card = CreditCard.joins(:checking_account).select("accounts.user_id")
          with_loan = Loan.where(status: Loan::OPEN_PROPOSALS + %w[active]).joins(:checking_account).select("accounts.user_id")
          candidates = clients.where.not(id: with_card).where.not(id: with_loan).index_by(&:id)
          candidates.map { |id, user| item(user).merge(balance_cents: finances[id].deposits_cents) }
                    .select { |c| c[:balance_cents].positive? }.max_by(5) { |c| c[:balance_cents] }
        end

        def item(user) = { client_id: user.id, client_name: user.display_name }
      end
    end
  end
end
