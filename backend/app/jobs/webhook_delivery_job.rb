require "net/http"

# Sends one webhook to a merchant and retries until it gets a 2xx, for about
# two days (RETRY_SCHEDULE), so a merchant whose server is down for hours
# still gets every event. After that the delivery is marked failed and can be
# resent from the dashboard (POST /merchant/webhook_deliveries/:id/redeliver).
# Merchants verify the Kinko-Signature header (see Webhooks::Signature).
class WebhookDeliveryJob < ApplicationJob
  queue_as :webhooks

  # Wait before retry n (after attempt n failed). 8 attempts over ~45 h.
  RETRY_SCHEDULE = [ 1.minute, 5.minutes, 30.minutes, 2.hours, 6.hours, 12.hours, 24.hours ].freeze
  MAX_ATTEMPTS = RETRY_SCHEDULE.size + 1
  JITTER = 0.1
  TIMEOUT = 5 # seconds

  class DeliveryFailed < StandardError; end

  def self.retry_delay(executions)
    base = RETRY_SCHEDULE.fetch(executions - 1, RETRY_SCHEDULE.last)
    base + (base * JITTER * rand).round
  end

  retry_on DeliveryFailed, wait: ->(executions) { retry_delay(executions) }, attempts: MAX_ATTEMPTS do |job, _error|
    WebhookDelivery.find_by(id: job.arguments.first)&.update!(status: "failed")
  end

  def perform(delivery_id)
    delivery = WebhookDelivery.includes(:webhook_endpoint).find_by(id: delivery_id)
    return if delivery.nil? || delivery.status == "succeeded"

    endpoint = delivery.webhook_endpoint
    return delivery.update!(status: "failed", last_error: "Endpoint disabled") unless endpoint.active?

    body = delivery.payload.to_json
    delivery.increment!(:attempts)

    uri = URI.parse(endpoint.url)
    address = connect_address(uri)
    unless address
      delivery.update!(last_error: "Unsafe URL")
      raise DeliveryFailed, "Unsafe URL"
    end

    response = post(uri, address, endpoint, delivery, body)
    delivery.update!(last_response_code: response.code.to_i)

    if response.is_a?(Net::HTTPSuccess)
      delivery.update!(status: "succeeded", delivered_at: Time.current, last_error: nil)
    else
      delivery.update!(last_error: "HTTP #{response.code}")
      raise DeliveryFailed, "HTTP #{response.code}"
    end
  rescue Net::OpenTimeout, Net::ReadTimeout, SocketError, SystemCallError, OpenSSL::SSL::SSLError, IOError => e
    delivery&.update!(last_error: e.class.name)
    raise DeliveryFailed, e.class.name
  end

  private

  # The IP to connect to. The host is resolved once and checked here, and the
  # connection goes to that exact address: resolving again in Net::HTTP would
  # let a short-TTL record point to 127.0.0.1 after the check (DNS rebinding).
  # In development and test local receivers are allowed, so the host is used.
  def connect_address(uri)
    return uri.host if WebhookEndpoint.allow_insecure?

    WebhookEndpoint.resolve_public_address(uri.host)
  end

  def post(uri, address, endpoint, delivery, body)
    request = Net::HTTP::Post.new(uri)
    request["Content-Type"] = "application/json"
    request["User-Agent"] = "Kinko-Webhooks/1.0"
    request["Kinko-Event-Id"] = delivery.event_id
    request["Kinko-Signature"] = Webhooks::Signature.header(body, endpoint.signing_secrets)
    request.body = body

    # Host header, TLS SNI and certificate verification use uri.host; the
    # TCP connection goes to `address`. Redirects are never followed.
    http = Net::HTTP.new(uri.host, uri.port)
    http.ipaddr = address unless address == uri.host
    http.use_ssl = uri.scheme == "https"
    http.open_timeout = TIMEOUT
    http.read_timeout = TIMEOUT
    http.start { |conn| conn.request(request) }
  end
end
