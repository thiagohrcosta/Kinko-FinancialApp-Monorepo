# One contact between Kinko and a client. follow_up_on puts it on the account
# manager's list for that day; in a collection it is the day the client promised
# to pay promised_cents.
class ClientInteraction < ApplicationRecord
  KINDS = %w[note call email meeting collection].freeze

  MAX_PROMISED_CENTS = 100_000_000_00

  belongs_to :client, class_name: "User"
  belongs_to :author, class_name: "User"

  validates :kind, inclusion: { in: KINDS }
  validates :body, presence: true, length: { maximum: 2000 }
  validates :promised_cents, numericality: { only_integer: true, greater_than: 0, less_than_or_equal_to: MAX_PROMISED_CENTS }, allow_nil: true
  validate :promise_only_in_collections
  validate :follow_up_not_in_the_past, on: :create

  scope :open_follow_ups, -> { where.not(follow_up_on: nil).where(follow_up_done_at: nil) }
  # A note is not a contact with the client.
  scope :contacts, -> { where.not(kind: "note") }

  def as_staff_json
    { id: id, kind: kind, body: body, author: author.full_name, created_at: created_at.iso8601,
      follow_up_on: follow_up_on&.iso8601, follow_up_done_at: follow_up_done_at&.iso8601, promised_cents: promised_cents }
  end

  private

  def promise_only_in_collections
    errors.add(:promised_cents, "is only for collections") if promised_cents && kind != "collection"
    errors.add(:follow_up_on, "is required with a promised amount") if promised_cents && follow_up_on.nil?
  end

  def follow_up_not_in_the_past
    errors.add(:follow_up_on, "can't be in the past") if follow_up_on&.past?
  end
end
