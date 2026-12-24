# app/concerns/authenticatable.rb
module Authenticatable
  extend ActiveSupport::Concern

  included do
    before_action :authenticate_user!
  end

  private

  def authenticate_user!
    header = request.headers["Authorization"].to_s
    token = header.split(" ").last
    token = nil if header.match?(/\ABearer\s*\z/i)
    raise ExceptionHandler::MissingToken, "Unauthorized" if token.blank?

    @decoded = JsonWebToken.decode(token)

    user = User.find(@decoded[:user_id])
    return render_access_blocked if user.access_blocked?
    raise ExceptionHandler::InvalidToken, "Session ended" unless user.session_current?(@decoded)

    @current_user = user
  rescue JWT::ExpiredSignature
    raise ExceptionHandler::InvalidToken, "Token expired"
  rescue JWT::DecodeError
    raise ExceptionHandler::InvalidToken, "Invalid token"
  rescue ActiveRecord::RecordNotFound
    render json: { error: "User not found" }, status: :unauthorized
  end

  # The same answer everywhere, whatever error shape the controller uses. It
  # never says why: the reason is for Kinko's staff.
  def render_access_blocked
    render json: { error: { type: "permission_error", code: "access_blocked", param: nil,
                            message: "Your access to Kinko is blocked. Contact support." } }, status: :forbidden
  end

  def current_user
    @current_user
  end
end
