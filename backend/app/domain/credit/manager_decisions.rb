module Credit
  # Card and overdraft decisions made by Kinko's managers. Within
  # Credit::Authority an account manager decides; above it, their approval of a
  # request is kept as a proposal for a general manager.
  class ManagerDecisions
    def approve_application(application:, staff:, card_limit_cents:, overdraft_limit_cents:, reason: nil)
      limits = Applications.parse_limits!(card_limit_cents, overdraft_limit_cents, card_required: true)
      decide(application, staff) do |client|
        if staff.general_manager? || Authority.covers?(client: client, **limits)
          Applications.new.approve(application: application, admin: staff, reason: reason, **limits)
        else
          escalate(application, staff, limits, reason)
        end
      end
    end

    def decline_application(application:, staff:, reason:)
      decide(application, staff) { Applications.new.decline(application: application, admin: staff, reason: reason) }
    end

    def change_limits(card:, staff:, card_limit_cents:, overdraft_limit_cents:, reason:)
      limits = Applications.parse_limits!(card_limit_cents, overdraft_limit_cents)
      User.transaction do
        client = Staff::Decision.lock_client!(card.user)
        # Another decision may have lowered the limits while this one waited.
        card.reload
        raise AboveAuthority unless staff.general_manager? || lowers?(card, limits) || Authority.covers?(client: client, **limits)

        Applications.new.change_limits(card: card, admin: staff, reason: reason, **limits)
      end
    end

    private

    # Taking credit away never needs more authority.
    def lowers?(card, limits)
      limits[:card_limit_cents] <= card.limit_cents && limits[:overdraft_limit_cents] <= card.checking_account.overdraft_limit_cents
    end

    def decide(application, staff)
      raise OwnApplication if application.user_id == staff.id

      CreditApplication.transaction do
        client = Staff::Decision.lock_client!(application.user)
        application.reload
        raise AlreadyEscalated if application.escalated? && !staff.general_manager?

        yield client
      end
      application
    end

    def escalate(application, staff, limits, reason)
      raise AlreadyDecided unless application.pending?

      application.update!(escalated_by: staff, escalated_at: Time.current, proposal_reason: reason.presence,
                          proposed_card_limit_cents: limits[:card_limit_cents],
                          proposed_overdraft_limit_cents: limits[:overdraft_limit_cents])
      AdminAuditEvent.record!(admin: staff, action: "credit_application.escalated", subject: application,
                              details: { client_id: application.user_id, reason: reason.presence, **limits })
    end
  end
end
