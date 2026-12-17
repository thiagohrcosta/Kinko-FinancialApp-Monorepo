require "uri"

module Payments
  # success_url / cancel_url of the hosted checkout: where Kinko sends the
  # customer back to the merchant's site. Absolute https URLs only; plain
  # http is accepted in development and test, where stores run on localhost.
  module RedirectUrl
    MAX_LENGTH = 2000

    module_function

    def valid?(raw)
      return false if raw.blank? || raw.length > MAX_LENGTH

      uri = URI.parse(raw)
      return false unless uri.is_a?(URI::HTTP) && uri.host.present? && uri.userinfo.nil?

      uri.scheme == "https" || (uri.scheme == "http" && Rails.env.local?)
    rescue URI::InvalidURIError
      false
    end

    # Adds query parameters, keeping the ones the merchant already put in the URL.
    def with_params(raw, params)
      uri = URI.parse(raw)
      query = URI.decode_www_form(uri.query.to_s) + params.map { |k, v| [ k.to_s, v.to_s ] }
      uri.query = URI.encode_www_form(query)
      uri.to_s
    end
  end
end
