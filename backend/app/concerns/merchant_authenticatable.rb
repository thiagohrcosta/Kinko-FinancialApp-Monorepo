# Authenticates merchant (business) requests.
#
#   Authorization: Bearer kinko_sk_...   → server-to-server integrations
#   Authorization: Bearer <JWT>          → the merchant's own dashboard
#
# Controllers that manage credentials (API keys, webhook secrets) call
# `merchant_session_only!` so a leaked API key cannot mint new keys.
#
# Mode: a live key (kinko_sk_live_…) only sees live charges and a test key
# (kinko_sk_test_…) only test charges. The dashboard picks the mode with
# ?mode=test (default live).
module MerchantAuthenticatable
  extend ActiveSupport::Concern
  include Authenticatable
  include GatewayErrorRendering

  included do
    skip_before_action :authenticate_user!
    before_action :authenticate_merchant!
  end

  class_methods do
    def merchant_session_only!
      before_action :require_session!
    end
  end

  private

  attr_reader :current_api_key

  def authenticate_merchant!
    token = request.headers["Authorization"].to_s[/\ABearer\s+(\S+)\z/i, 1]

    if token&.start_with?(MerchantApiKey::PREFIX)
      @current_api_key = MerchantApiKey.authenticate(token)
      unless @current_api_key
        return render_gateway_error(:unauthorized, "authentication_error", "invalid_api_key",
                                    "Invalid or revoked API key")
      end

      return render_access_blocked if @current_api_key.user.access_blocked?

      @current_api_key.touch_last_used!
      @current_user = @current_api_key.user
    else
      authenticate_user!
      return if performed?
    end

    return if current_user.business?

    render_gateway_error(:forbidden, "permission_error", "business_account_required", "Business account required")
  end

  def require_session!
    return unless current_api_key

    render_gateway_error(:forbidden, "permission_error", "session_required",
                         "This endpoint requires a dashboard session, not an API key")
  end

  # true: live data; false: test data.
  def livemode
    return current_api_key.livemode if current_api_key

    params[:mode] != "test"
  end

  def current_merchant
    current_user
  end
end
