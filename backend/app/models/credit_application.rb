class CreditApplication < ApplicationRecord
  STATUSES = %w[pending approved declined].freeze

  belongs_to :user
  belongs_to :decided_by, class_name: "User", optional: true
  # The account manager who proposed limits above their authority.
  belongs_to :escalated_by, class_name: "User", optional: true

  validates :status, inclusion: { in: STATUSES }
  validates :due_day, inclusion: { in: ->(_) { Credit::Terms::DUE_DAYS } }
  validates :decision_reason, length: { maximum: 500 }
  validates :proposal_reason, length: { maximum: 500 }

  def pending? = status == "pending"
  def escalated? = escalated_at.present?

  # What the customer sees: never the score or who decided.
  def as_customer_json
    { id: public_id, status: status, due_day: due_day, reason: (decision_reason if status == "declined"),
      created_at: created_at.iso8601, decided_at: decided_at&.iso8601 }
  end
end
