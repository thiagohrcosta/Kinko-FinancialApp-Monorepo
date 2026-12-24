module Staff
  # Blocks and releases a person's LOGIN. The bank account is a different thing
  # (Account#block!): with the login blocked, the balance stays, money still
  # arrives and automatic debits still run.
  #
  # Only a general manager blocks. An account manager asks.
  class AccessControl
    def block(user:, by:, reason:)
      reason = Staff::Decision.reason!(reason)
      User.transaction do
        lock_target!(user, by)
        block_now(user, by, reason)
        user.access_block_requests.pending.each { |request| close(request, by, "approved", reason) }
      end
      disconnect(user)
      user
    end

    def unblock(user:, by:, reason:)
      reason = Staff::Decision.reason!(reason)
      User.transaction do
        lock_target!(user, by)
        raise AccessNotBlocked unless user.access_blocked?

        user.update!(access_blocked_at: nil, access_blocked_reason: nil)
        AdminAuditEvent.record!(admin: by, action: "access.unblocked", subject: user, details: { reason: reason })
      end
      user
    end

    def request_block(client:, by:, reason:)
      reason = Staff::Decision.reason!(reason)
      User.transaction do
        Staff::Decision.lock_client!(client)
        raise AccessAlreadyBlocked if client.access_blocked?

        client.access_block_requests.create!(requested_by: by, reason: reason).tap do |request|
          AdminAuditEvent.record!(admin: by, action: "access.block_requested", subject: client, details: { request: request.public_id, reason: reason })
        end
      end
    rescue ActiveRecord::RecordNotUnique
      raise BlockRequestExists
    end

    def approve(request:, by:, reason: nil)
      decide(request, by) do |user|
        block_now(user, by, request.reason)
        close(request, by, "approved", reason.presence)
      end
      disconnect(request.user)
      request
    end

    def reject(request:, by:, reason:)
      reason = Staff::Decision.reason!(reason)
      decide(request, by) do |user|
        close(request, by, "rejected", reason)
        AdminAuditEvent.record!(admin: by, action: "access.block_rejected", subject: user, details: { request: request.public_id, reason: reason })
      end
      request
    end

    private

    def decide(request, by)
      User.transaction do
        lock_target!(request.user, by)
        request.lock!
        raise RequestAlreadyDecided unless request.pending?

        yield request.user
      end
    end

    def lock_target!(user, by)
      raise NotAllowed unless by.general_manager?

      Staff::Decision.lock_client!(user)
      raise ProtectedUser if user.id == by.id || user.admin? || user.general_manager? || user.internal?
    end

    # Raising session_version ends every session, also after a later unblock.
    def block_now(user, by, reason)
      raise AccessAlreadyBlocked if user.access_blocked?

      user.update!(access_blocked_at: Time.current, access_blocked_reason: reason, session_version: user.session_version + 1)
      AdminAuditEvent.record!(admin: by, action: "access.blocked", subject: user, details: { reason: reason })
    end

    def close(request, by, status, reason)
      request.update!(status: status, decided_by: by, decided_at: Time.current, decision_reason: reason)
    end

    # Open live connections stop here (see NotificationsChannel).
    def disconnect(user)
      Credit::Notifier.call(user, "access_blocked")
    end
  end
end
