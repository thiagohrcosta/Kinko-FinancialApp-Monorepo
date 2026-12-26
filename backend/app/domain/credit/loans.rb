module Credit
  # The life of a loan before any money moves, and the moment it does.
  #
  # A client asks, or their account manager offers. Within Credit::Authority the
  # manager decides alone; above it the proposal waits for a general manager.
  # Nothing is paid out until the client accepts.
  class Loans
    def request(client:, kind:, amount_cents:, months:, purpose:)
      open_proposal(client) do |checking|
        checking.loans.create!(**LoanTerms.parse!(kind: kind, amount_cents: amount_cents, months: months),
                               purpose: purpose, status: "requested")
      end
    end

    def offer(manager:, client:, kind:, amount_cents:, months:, purpose:)
      loan = open_proposal(client) do |checking|
        terms = LoanTerms.parse!(kind: kind, amount_cents: amount_cents, months: months)
        within = Authority.covers?(client: client, new_loan_cents: terms[:principal_cents])
        checking.loans.create!(**terms, purpose: purpose, manager: manager, **(within ? offered : { status: "pending_approval" })).tap do |created|
          audit(manager, "loan.#{created.status}", created)
        end
      end
      notify_offer(loan)
    end

    # An account manager answers a client's request; a general manager also
    # answers proposals, whatever the amount.
    def approve(loan:, staff:)
      decide(loan, staff) do |client|
        manager = loan.manager || (staff if staff.account_manager?)
        if staff.general_manager? || Authority.covers?(client: client, new_loan_cents: loan.principal_cents)
          loan.update!(manager: manager, decided_by: staff, **offered)
        else
          loan.update!(manager: manager, status: "pending_approval")
        end
        audit(staff, "loan.#{loan.status}", loan)
      end
      notify_offer(loan)
    end

    def decline(loan:, staff:, reason:)
      raise Payments::InvalidParams.new("reason is required", param: "reason") if reason.blank?

      decide(loan, staff) do
        loan.update!(status: "declined", decided_by: staff, decision_reason: reason)
        audit(staff, "loan.declined", loan, reason: reason)
      end
      Notifier.call(loan.client, "loan_declined")
      loan
    end

    # Pays the loan out, once: a repeated click gets the same loan back.
    def accept(loan:, autopay: false, today: Date.current)
      Loan.transaction do
        Staff::Decision.lock_client!(loan.client)
        loan.lock!
        next if loan.active? || loan.paid?
        raise LoanNotOpen unless loan.offered?
        raise LoanOfferExpired if loan.lapsed?

        ledger_account = Account.create!(user: loan.client, kind: "loan")
        loan.update!(status: "active", ledger_account: ledger_account, activated_at: Time.current, autopay: autopay)
        loan.plan.parts.each do |part|
          loan.installments.create!(number: part.number, due_on: today >> part.number, principal_cents: part.principal_cents,
                                    interest_cents: part.interest_cents)
        end
        pay_out(loan)
      end
      loan
    end

    def refuse(loan:)
      loan.with_lock do
        next if loan.refused?
        raise LoanNotOpen unless Loan::OPEN_PROPOSALS.include?(loan.status)

        loan.update!(status: "refused")
      end
      loan
    end

    private

    def offered = { status: "offered", offer_expires_at: LoanTerms::OFFER_VALID_DAYS.days.from_now }

    def open_proposal(client)
      Loan.transaction do
        Staff::Decision.lock_client!(client)
        checking = client.primary_account
        raise Payments::AccountBlocked if checking.blocked?

        checking.loans.lapsed.update_all(status: "expired", updated_at: Time.current)
        yield checking
      end
    rescue ActiveRecord::RecordNotUnique
      raise LoanProposalExists
    end

    def decide(loan, staff)
      client = loan.client
      raise OwnApplication if client.id == staff.id

      Loan.transaction do
        Staff::Decision.lock_client!(client)
        loan.lock!
        answerable = staff.general_manager? ? %w[requested pending_approval] : %w[requested]
        raise LoanNotOpen unless answerable.include?(loan.status)

        yield client
      end
      loan
    end

    # The debt can't go past the principal: it is the credit limit of the loan's
    # account (AccountRepository). The id repeats, so the ledger refuses a second payout.
    def pay_out(loan)
      id = "loan:#{loan.public_id}"
      amount = Ledger.money(loan.principal_cents)
      AccountRepository.with_locked(loan.ledger_account.uuid, loan.checking_account.uuid) do |debt, checking|
        raise Payments::AccountBlocked if checking.blocked?

        debt.debit!(amount, transaction_id: id, description: "Loan paid out")
        checking.credit!(amount, transaction_id: id, description: loan.kind == "financing" ? "Kinko financing" : "Kinko loan")
      end
    end

    def audit(staff, action, loan, **details)
      AdminAuditEvent.record!(admin: staff, action: action, subject: loan, details: {
        client_id: loan.client.id, principal_cents: loan.principal_cents, months: loan.months, **details
      })
    end

    def notify_offer(loan)
      Notifier.call(loan.client, "loan_offered") if loan.offered?
      loan
    end
  end
end
