module Staff
  # Who works at Kinko and who looks after which client. General managers only;
  # general managers themselves are made with bin/rails "staff:promote[…]".
  class Team
    MAX_ASSIGNMENTS = 100

    def hire(user:, by:)
      change(user, by, "staff.hired") do
        raise ProtectedUser if user.internal?
        raise NotACustomer unless user.role == "customer"

        user.update!(role: "account_manager", account_manager: nil)
        {}
      end
    end

    # The clients go back to the list of clients without a manager. What the
    # manager signed and wrote keeps their name.
    def dismiss(user:, by:)
      change(user, by, "staff.dismissed") do
        raise ProtectedUser unless user.account_manager?

        clients = user.clients.ids
        User.where(id: clients).update_all(account_manager_id: nil, updated_at: Time.current)
        user.update!(role: "customer")
        { released_clients: clients.size }
      end
    end

    # manager: nil removes the client from any portfolio.
    def assign(client_ids:, manager:, by:)
      raise NotAllowed unless by.general_manager?

      ids = Array(client_ids).map(&:to_i).uniq
      raise Payments::InvalidParams.new("client_ids must have 1 to #{MAX_ASSIGNMENTS} clients", param: "client_ids") unless ids.size.between?(1, MAX_ASSIGNMENTS)

      User.transaction do
        # Locked, so a manager can't be dismissed while receiving clients.
        manager&.lock!("FOR NO KEY UPDATE")
        raise Payments::InvalidParams.new("manager_id must be an account manager", param: "manager_id") if manager && !manager.account_manager?

        clients = User.clients.where(id: ids).order(:id).lock("FOR NO KEY UPDATE").to_a
        raise ActiveRecord::RecordNotFound.new("", "Client") if clients.size != ids.size

        clients.each { |client| move(client, manager, by) }
      end
    end

    private

    def move(client, manager, by)
      return if client.account_manager_id == manager&.id

      previous = client.account_manager_id
      client.update!(account_manager: manager)
      AdminAuditEvent.record!(admin: by, action: "client.assigned", subject: client, details: { from: previous, to: manager&.id })
    end

    # The block makes the change and returns the details for the audit log.
    def change(user, by, action)
      raise NotAllowed unless by.general_manager?

      User.transaction do
        user.lock!("FOR NO KEY UPDATE")
        AdminAuditEvent.record!(admin: by, action: action, subject: user, details: yield)
      end
      user
    end
  end
end
