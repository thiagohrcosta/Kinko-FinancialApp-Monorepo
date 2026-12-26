# Admin area, also open to general managers. The role is read from the database on every request (never from
# the token), and everyone else gets the same 404 an unknown route has.
module AdminAuthenticatable
  extend ActiveSupport::Concern
  include Authenticatable
  include GatewayErrorRendering

  included do
    before_action :require_admin!
  end

  private

  def require_admin!
    return if current_user.admin? || current_user.general_manager?

    render_gateway_error(:not_found, "invalid_request_error", "resource_missing", "Not found")
  end
end
