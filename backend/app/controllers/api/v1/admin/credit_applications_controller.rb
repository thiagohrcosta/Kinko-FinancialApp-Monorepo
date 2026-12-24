module Api
  module V1
    module Admin
      class CreditApplicationsController < ApplicationController
        include AdminAuthenticatable

        # GET /api/v1/admin/credit_applications?status=pending (oldest first)
        def index
          status = params.fetch(:status, "pending")
          unless CreditApplication::STATUSES.include?(status)
            raise Payments::InvalidParams.new("status must be one of #{CreditApplication::STATUSES.join(', ')}", param: "status")
          end

          applications = CreditApplication.includes(:user).where(status: status).order(:created_at).limit(100)
          render json: { data: applications.map { |a| summary(a) } }
        end

        # GET /api/v1/admin/credit_applications/:id
        def show
          application = find_application
          account = application.user.primary_account
          # A decided application shows the score the decision was based on.
          score = application.score_details || ::Credit::ScoreAccount.new.call(account: account)
          AdminAuditEvent.record!(admin: current_user, action: "credit_application.view", subject: application)

          render json: summary(application).merge(
            applicant: applicant(application.user), score: score,
            account: { status: account.status, balance_cents: account.balance_cents, opened_at: account.created_at.iso8601 },
            allowed_limits_cents: ::Credit::Terms::CARD_LIMITS,
            can_decide: application.pending? && application.user_id != current_user.id
          )
        end

        # POST /api/v1/admin/credit_applications/:id/approve
        def approve
          service.approve(application: find_application, admin: current_user, card_limit_cents: params.require(:card_limit_cents),
                          overdraft_limit_cents: params.require(:overdraft_limit_cents), reason: params[:reason])
          render json: summary(find_application)
        end

        # POST /api/v1/admin/credit_applications/:id/decline
        def decline
          service.decline(application: find_application, admin: current_user, reason: params.require(:reason))
          render json: summary(find_application)
        end

        private

        def service = ::Credit::Applications.new
        def find_application = CreditApplication.includes(:user).find_by!(public_id: params[:id])

        def summary(application)
          {
            id: application.public_id, status: application.status, due_day: application.due_day,
            applicant_name: application.user.display_name, score_at_decision: application.score,
            card_limit_cents: application.card_limit_cents, overdraft_limit_cents: application.overdraft_limit_cents,
            decision_reason: application.decision_reason, decided_by: application.decided_by&.full_name,
            decided_at: application.decided_at&.iso8601, created_at: application.created_at.iso8601
          }
        end

        # Only what the decision needs: no document number, phone or street.
        def applicant(user)
          { name: user.full_name, email: user.email, user_type: user.user_type, business_name: user.business_name,
            business_sector: user.business_sector, city: user.address_city, state: user.address_state,
            customer_since: user.created_at.iso8601 }
        end
      end
    end
  end
end
