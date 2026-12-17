require "openssl"

module Webhooks
  # Kinko-Signature: t=<unix timestamp>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
  #
  # Merchants recompute the HMAC with their signing secret over the raw body
  # and reject old timestamps (replay protection), the same scheme as Stripe.
  #
  # Right after a secret rotation the header carries one v1 per valid secret
  # (new first, then the previous one for 24 h), so a merchant that still has
  # the old secret keeps accepting deliveries. A receiver accepts the request
  # when ANY v1 matches.
  module Signature
    TOLERANCE = 5 * 60 # seconds

    module_function

    def header(body, secrets, timestamp: Time.now.to_i)
      signatures = Array(secrets).compact.map { |secret| "v1=#{compute(body, secret, timestamp)}" }
      ([ "t=#{timestamp}" ] + signatures).join(",")
    end

    def compute(body, secret, timestamp)
      OpenSSL::HMAC.hexdigest("SHA256", secret, "#{timestamp}.#{body}")
    end

    # Reference implementation of the merchant-side check (used in specs and
    # shown in the docs).
    def valid?(body, header, secret, now: Time.now.to_i)
      # Malformed pairs (no "=") are ignored instead of raising.
      pairs = header.to_s.split(",").filter_map { |kv| kv.strip.split("=", 2) if kv.include?("=") }
      timestamp = Integer(pairs.find { |k, _| k == "t" }&.last, exception: false)
      signatures = pairs.filter_map { |k, v| v if k == "v1" }
      return false unless timestamp && signatures.any?
      return false if (now - timestamp).abs > TOLERANCE

      expected = compute(body, secret, timestamp)
      signatures.any? { |sig| OpenSSL.secure_compare(expected, sig) }
    end
  end
end
