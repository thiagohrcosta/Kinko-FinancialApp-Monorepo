# Kinko's managers. The role is read from the database on every request (never
# from the token), and everyone else gets the same 404 an unknown route has.
#
# An account manager reaches only the clients of their own portfolio; a general
# manager reaches every client. Always load clients through `visible_clients`.
module ManagerAuthenticatable
  extend ActiveSupport::Concern
  include Authenticatable
  include GatewayErrorRendering

  included do
    before_action :require_manager!
  end

  class_methods do
    def general_manager_only!
      before_action { render_not_found unless performed? || current_user.general_manager? }
    end
  end

  private

  def require_manager!
    render_not_found unless current_user.account_manager? || current_user.general_manager?
  end

  def render_not_found
    render_gateway_error(:not_found, "invalid_request_error", "resource_missing", "Not found")
  end

  def visible_clients
    current_user.general_manager? ? User.clients : User.clients.where(account_manager_id: current_user.id)
  end

  def find_client(id = params[:client_id]) = visible_clients.find(id)

  def render_profile(client)
    render json: Staff::ClientProfile.new(client, viewer: current_user).as_json
  end

  def period_days
    days = params.fetch(:days, 30).to_i
    [ 30, 90, 365 ].include?(days) ? days : 30
  end
end
