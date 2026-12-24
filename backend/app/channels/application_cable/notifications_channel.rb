module ApplicationCable
  class NotificationsChannel < ApplicationCable::Channel
    def subscribed
      token = params[:token]

      unless token.present?
        reject_subscription
        return
      end

      begin
        decoded = JsonWebToken.decode(token)
        user_id = decoded[:user_id]

        user = User.find(user_id)
        return reject if user.access_blocked? || !user.session_current?(decoded)

        # A blocked login stops receiving at once, without waiting to reconnect.
        stream_from "notifications:user:#{user_id}", coder: ActiveSupport::JSON do |message|
          transmit(message)
          stop_all_streams if message["type"] == "access_blocked"
        end

        Rails.logger.info("✓ NotificationsChannel subscribed: user_id=#{user_id}")
      rescue => e
        Rails.logger.error("NotificationsChannel subscription failed: #{e.message}")
        reject_subscription
      end
    end

    def unsubscribed
      Rails.logger.info("✓ NotificationsChannel unsubscribed")
    end
  end
end
