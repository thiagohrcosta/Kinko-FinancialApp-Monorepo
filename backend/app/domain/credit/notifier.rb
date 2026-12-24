module Credit
  # Live messages to the customer's apps. Sent after the commit; a failure here
  # never undoes anything.
  module Notifier
    def self.call(user, type, **data)
      ActiveRecord.after_all_transactions_commit do
        ActionCable.server.broadcast("notifications:user:#{user.id}", { type: type, timestamp: Time.current.iso8601, **data })
      rescue => e
        Rails.logger.error("Failed to send #{type} notification: #{e.class}")
      end
    end
  end
end
