module Api
  module V1
    module Management
      class ApprovalsController < ApplicationController
        include ManagerAuthenticatable
        general_manager_only!

        # GET /api/v1/management/approvals
        def show
          render json: {
            applications: Staff::Approvals.applications.limit(100).map { |a| application_json(a) },
            loans: Staff::Approvals.loans.limit(100).map(&:as_staff_json),
            block_requests: Staff::Approvals.block_requests.limit(100).map(&:as_staff_json)
          }
        end

        private

        def application_json(application)
          { id: application.public_id, client: { id: application.user_id, name: application.user.display_name, employee: application.user.role != "customer" },
            created_at: application.created_at.iso8601, proposed_by: application.escalated_by&.full_name,
            card_limit_cents: application.proposed_card_limit_cents, overdraft_limit_cents: application.proposed_overdraft_limit_cents,
            reason: application.proposal_reason }
        end
      end
    end
  end
end
