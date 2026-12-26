module Credit
  # A customer asks for a card; a person at Kinko decides.
  class Applications
    # Checked limits, or an error the API can return.
    def self.parse_limits!(card_limit_cents, overdraft_limit_cents, card_required: false)
      limits = { card_limit_cents: parse_limit(card_limit_cents, "card_limit_cents"),
                 overdraft_limit_cents: parse_limit(overdraft_limit_cents, "overdraft_limit_cents") }
      return limits unless card_required && limits[:card_limit_cents].zero?

      raise Payments::InvalidParams.new("card_limit_cents must be greater than 0", param: "card_limit_cents")
    end

    def self.parse_limit(raw, param)
      cents = raw.is_a?(Integer) ? raw : Integer(raw.to_s, 10, exception: false)
      return cents if Terms::CARD_LIMITS.include?(cents)

      raise Payments::InvalidParams.new("#{param} must be one of #{Terms::CARD_LIMITS.join(', ')}", param: param)
    end
    private_class_method :parse_limit

    def apply(user:, due_day:)
      raise AlreadyHasCard if user.credit_card
      raise Payments::AccountBlocked if user.primary_account.blocked?

      user.credit_applications.create!(due_day: due_day)
    rescue ActiveRecord::RecordNotUnique
      raise AlreadyApplied
    end

    def approve(application:, admin:, card_limit_cents:, overdraft_limit_cents:, reason: nil)
      limits = self.class.parse_limits!(card_limit_cents, overdraft_limit_cents, card_required: true)
      card_limit, overdraft_limit = limits.values_at(:card_limit_cents, :overdraft_limit_cents)

      decide(application, admin, "approved", reason, card_limit_cents: card_limit, overdraft_limit_cents: overdraft_limit) do
        checking = application.user.primary_account
        checking.lock!
        raise AlreadyHasCard if checking.credit_card

        checking.update!(overdraft_limit_cents: overdraft_limit)
        ledger_account = Account.create!(user: application.user, kind: "credit_card")
        CreditCard.create!(checking_account: checking, ledger_account: ledger_account, limit_cents: card_limit,
                           due_day: application.due_day)
      end
    end

    def decline(application:, admin:, reason:)
      raise Payments::InvalidParams.new("reason is required", param: "reason") if reason.blank?

      decide(application, admin, "declined", reason)
    end

    def change_limits(card:, admin:, card_limit_cents:, overdraft_limit_cents:, reason:)
      raise OwnApplication if card.user.id == admin.id
      raise Payments::InvalidParams.new("reason is required", param: "reason") if reason.blank?

      limits = self.class.parse_limits!(card_limit_cents, overdraft_limit_cents)
      card_limit, overdraft_limit = limits.values_at(:card_limit_cents, :overdraft_limit_cents)
      CreditCard.transaction do
        Staff::Decision.lock_client!(card.user)
        card.with_ledger_lock do
          before = { card_limit_cents: card.limit_cents, overdraft_limit_cents: card.checking_account.overdraft_limit_cents }
          card.update!(limit_cents: card_limit)
          card.checking_account.update!(overdraft_limit_cents: overdraft_limit)
          AdminAuditEvent.record!(admin: admin, action: "credit_limits.change", subject: card, details: {
            before: before, after: { card_limit_cents: card_limit, overdraft_limit_cents: overdraft_limit }, reason: reason
          })
        end
      end
      Notifier.call(card.user, "credit_limits_changed")
      card
    end

    private

    # The client is locked first, like in every decision about them, so nobody
    # else decides on limits that are about to change. Then the application row:
    # two admins can't decide twice.
    def decide(application, admin, status, reason, **limits)
      raise OwnApplication if application.user_id == admin.id

      CreditApplication.transaction do
        Staff::Decision.lock_client!(application.user)
        application.lock!
        raise AlreadyDecided unless application.pending?

        details = ScoreAccount.new.call(account: application.user.primary_account)
        yield if block_given?
        application.update!(status: status, decided_by: admin, decided_at: Time.current, decision_reason: reason.presence,
                            score: details[:score], score_details: details, **limits)
        AdminAuditEvent.record!(admin: admin, action: "credit_application.#{status}", subject: application,
                                details: { reason: reason.presence, score: details[:score], **limits })
      end
      Notifier.call(application.user, "credit_application_#{status}")
      application
    end
  end
end
