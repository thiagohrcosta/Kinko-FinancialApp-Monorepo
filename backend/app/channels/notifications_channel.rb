# Live messages to the customer's apps. Clients subscribe by this exact name.
class NotificationsChannel < ApplicationCable::Channel
  def subscribed
    session = JsonWebToken.decode(params[:token])
    user = User.find(session[:user_id])
    return reject if user.access_blocked? || !user.session_current?(session)

    stream_from("notifications:user:#{user.id}", coder: ActiveSupport::JSON) { |message| relay(message) }
  rescue => e
    Rails.logger.warn("NotificationsChannel subscription refused: #{e.class}")
    reject
  end

  private

  # A blocked login stops receiving at once, without waiting to reconnect.
  def relay(message)
    transmit(message)
    stop_all_streams if message["type"] == "access_blocked"
  end
end
