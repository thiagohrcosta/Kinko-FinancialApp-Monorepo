# One error shape for every payment gateway endpoint (merchant API, payer
# side and hosted checkout):
#
#   { "error": { "type": "payment_error", "code": "insufficient_funds",
#                "message": "Insufficient funds", "param": null } }
#
# `code` is stable and meant for code; `message` is for humans and may change.
# Validation errors also list every message in `details`.
module GatewayErrorRendering
  extend ActiveSupport::Concern

  included do
    rescue_from Payments::PaymentError do |e|
      render_gateway_error(e.http_status, e.type, e.code, e.message, param: e.param)
    end

    rescue_from Payments::PaymentCode::InvalidCode do |e|
      render_gateway_error(:unprocessable_content, "invalid_request_error", "invalid_payment_code", e.message, param: "code")
    end

    rescue_from ActionController::ParameterMissing do |e|
      render_gateway_error(:bad_request, "invalid_request_error", "parameter_missing", "Missing parameter: #{e.param}",
                           param: e.param.to_s)
    end

    rescue_from ActiveRecord::RecordInvalid do |e|
      errors = e.record.errors
      render_gateway_error(:unprocessable_content, "invalid_request_error", "validation_failed",
                           errors.full_messages.join("; "), param: errors.attribute_names.first&.to_s,
                                                            details: errors.full_messages)
    end

    rescue_from ActiveRecord::RecordNotFound do |e|
      render_gateway_error(:not_found, "invalid_request_error", "resource_missing", not_found_message(e))
    end

    rescue_from ExceptionHandler::MissingToken do
      render_gateway_error(:unauthorized, "authentication_error", "authentication_required",
                           "Send your API key (or a dashboard session) as Authorization: Bearer <token>")
    end

    rescue_from ExceptionHandler::InvalidToken do |e|
      render_gateway_error(:unauthorized, "authentication_error", "invalid_token", e.message)
    end
  end

  private

  def render_gateway_error(status, type, code, message, param: nil, details: nil)
    error = { type: type, code: code, message: message, param: param }
    error[:details] = details if details
    render json: { error: error }, status: status
  end

  def not_found_message(error)
    model = error.respond_to?(:model) ? error.model : nil
    model.present? ? "#{model.underscore.humanize} not found" : "Not found"
  end
end
