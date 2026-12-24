# Append-only record of what admins saw and changed.
class AdminAuditEvent < ApplicationRecord
  belongs_to :admin, class_name: "User"

  def self.record!(admin:, action:, subject:, details: {})
    create!(admin: admin, action: action, subject_type: subject.class.name, subject_id: subject.id, details: details)
  end

  def readonly? = persisted?
end
