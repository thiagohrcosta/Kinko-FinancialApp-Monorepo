module Staff
  # Everything a manager needs about one client on one page. Not included on
  # purpose: the document number, the full address and who the client pays.
  class ClientProfile
    def initialize(client, viewer:)
      @client = client
      @viewer = viewer
      @account = client.primary_account
      @card = @account.credit_card
    end

    def as_json(*)
      {
        client: identity, access: access, account: account, card: card, exposure: exposure, overdue: overdue,
        application: application, score: score, loans: loans.map(&:as_staff_json),
        interactions: @client.client_interactions.includes(:author).order(id: :desc).limit(50).map(&:as_staff_json),
        allowed_limits_cents: Credit::Terms::CARD_LIMITS, loan_terms: Credit::LoanTerms.as_json, can: permissions
      }
    end

    private

    def identity
      { id: @client.id, name: @client.display_name, full_name: @client.full_name, email: @client.email, phone: @client.phone_number,
        user_type: @client.user_type, business_sector: @client.business_sector, city: @client.address_city, state: @client.address_state,
        client_since: @client.created_at.iso8601,
        manager: @client.account_manager && { id: @client.account_manager_id, name: @client.account_manager.full_name } }
    end

    def access
      { blocked: @client.access_blocked?, blocked_at: @client.access_blocked_at&.iso8601, reason: @client.access_blocked_reason,
        requests: @client.access_block_requests.includes(:requested_by, :decided_by, :user).order(id: :desc).limit(5).map(&:as_staff_json) }
    end

    def account
      { status: @account.status, balance_cents: @account.balance_cents, overdraft_limit_cents: @account.overdraft_limit_cents,
        opened_at: @account.created_at.iso8601 }
    end

    def card
      @card && { status: @card.usable? ? "active" : "blocked", limit_cents: @card.limit_cents, debt_cents: @card.debt_cents,
                 available_cents: @card.available_cents, due_day: @card.due_day }
    end

    def exposure
      { total_cents: Credit::Authority.exposure_cents(@client), authority_cents: Credit::Authority::ACCOUNT_MANAGER_CENTS }
    end

    def overdue = Delinquency.new(User.where(id: @client.id))[@client.id]&.as_json

    def pending_application = @pending_application ||= @client.credit_applications.find_by(status: "pending")

    def application
      a = pending_application or return
      { id: a.public_id, due_day: a.due_day, created_at: a.created_at.iso8601,
        escalation: a.escalated? ? { by: a.escalated_by.full_name, at: a.escalated_at.iso8601, reason: a.proposal_reason,
                                     card_limit_cents: a.proposed_card_limit_cents, overdraft_limit_cents: a.proposed_overdraft_limit_cents } : nil }
    end

    def score
      Credit::ScoreAccount.new.call(account: @account).slice(:score, :points, :penalties, :inputs, :flags, :suggested_limit_cents, :months)
    end

    def loans
      @loans ||= @account.loans.includes(:installments, :manager, :decided_by, :ledger_account, checking_account: :user).order(id: :desc).to_a
    end

    # What the screen offers. The server checks each one again when it is used.
    def permissions
      general = @viewer.general_manager?
      { decide_application: pending_application.present? && (general || !pending_application.escalated?), change_limits: @card.present?,
        offer_loan: !general && !@account.blocked? && loans.none? { |l| Loan::OPEN_PROPOSALS.include?(l.status) && !l.lapsed? },
        block_access: general && !@client.access_blocked?, unblock_access: general && @client.access_blocked?,
        request_access_block: !general && !@client.access_blocked? && @client.access_block_requests.pending.none? }
    end
  end
end
