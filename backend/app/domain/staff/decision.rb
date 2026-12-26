# Staff: Kinko's employees and what they do with clients.
#
# account_manager: a portfolio of clients, credit up to Credit::Authority.
# general_manager: every client, the bank's numbers, the team, and logins.
module Staff
  # What every decision about a client has in common.
  module Decision
    # One decision at a time per client (limits, loans, blocks, assignment).
    # NO KEY UPDATE: inserting a row that references the user doesn't wait for
    # it, so it can't deadlock with a movement of money.
    def self.lock_client!(client)
      client.lock!("FOR NO KEY UPDATE")
    end

    # The checked reason, or an error the API can return.
    def self.reason!(raw)
      reason = raw.to_s.strip
      raise Payments::InvalidParams.new("reason is required", param: "reason") if reason.empty?
      raise Payments::InvalidParams.new("reason is too long (maximum is 500 characters)", param: "reason") if reason.length > 500

      reason
    end
  end
end
