module Staff
  # What waits for a general manager: proposals above a manager's authority,
  # requests of clients nobody looks after, and login blocks.
  module Approvals
    def self.applications
      pending = CreditApplication.where(status: "pending").joins(:user)
      pending.where.not(escalated_at: nil).or(pending.where(users: { account_manager_id: nil }))
             .includes(:escalated_by, user: :account_manager).order(:created_at)
    end

    def self.loans
      proposals = Loan.joins(checking_account: :user)
      proposals.where(status: "pending_approval").or(proposals.where(status: "requested", users: { account_manager_id: nil }))
               .includes(:manager, :installments, :ledger_account, checking_account: :user).order(:created_at)
    end

    def self.block_requests
      AccessBlockRequest.pending.includes(:user, :requested_by).order(:created_at)
    end

    def self.counts
      { applications: applications.count, loans: loans.count, block_requests: block_requests.count }
    end
  end
end
