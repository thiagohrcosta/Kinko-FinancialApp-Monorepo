class WebhookDelivery < ApplicationRecord
  STATUSES = %w[pending succeeded failed].freeze

  belongs_to :webhook_endpoint

  validates :event_type, presence: true
  validates :status, inclusion: { in: STATUSES }

  # Records the event for the merchant (if it has an active endpoint) and
  # sends it after the surrounding transaction commits, so a rolled-back
  # payment never produces a webhook.
  def self.enqueue_for(user:, event_type:, data:)
    endpoint = WebhookEndpoint.find_by(user: user, active: true)
    return unless endpoint

    delivery = endpoint.deliveries.create!(event_type: event_type, payload: {})
    delivery.update_columns(payload: {
      id: "evt_#{delivery.public_id}",
      object: "event",
      type: event_type,
      livemode: data.fetch(:livemode, true),
      created_at: Time.current.iso8601,
      data: data
    })
    delivery.send_later
    delivery
  end

  # Sends the same event again (same event id, so the merchant's
  # de-duplication still works) as a new delivery with its own attempts.
  def redeliver!
    copy = webhook_endpoint.deliveries.create!(event_type: event_type, payload: payload)
    copy.send_later
    copy
  end

  def send_later
    ActiveRecord.after_all_transactions_commit { WebhookDeliveryJob.perform_later(id) }
  end

  def event_id
    payload["id"]
  end

  def as_json(*)
    {
      id: public_id,
      event_id: event_id,
      event_type: event_type,
      livemode: payload.fetch("livemode", true),
      status: status,
      attempts: attempts,
      last_response_code: last_response_code,
      last_error: last_error,
      created_at: created_at&.iso8601,
      delivered_at: delivered_at&.iso8601,
      # Exactly the body that was POSTed (dashboard only: it is the merchant's own data).
      payload: payload
    }
  end
end
