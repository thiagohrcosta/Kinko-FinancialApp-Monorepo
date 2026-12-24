# An account manager asks for a client's login to be blocked; a general manager
# decides (see Staff::AccessControl). It never touches the bank account.
class AccessBlockRequest < ApplicationRecord
  STATUSES = %w[pending approved rejected].freeze

  belongs_to :user
  belongs_to :requested_by, class_name: "User"
  belongs_to :decided_by, class_name: "User", optional: true

  validates :status, inclusion: { in: STATUSES }
  validates :reason, presence: true, length: { maximum: 500 }
  validates :decision_reason, length: { maximum: 500 }

  scope :pending, -> { where(status: "pending") }

  def pending? = status == "pending"

  def as_staff_json
    { id: public_id, status: status, reason: reason, client: { id: user_id, name: user.display_name },
      requested_by: requested_by.full_name, created_at: created_at.iso8601,
      decided_by: decided_by&.full_name, decided_at: decided_at&.iso8601, decision_reason: decision_reason }
  end
end
