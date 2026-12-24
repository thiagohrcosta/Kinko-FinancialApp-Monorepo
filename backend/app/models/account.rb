# kind:
# - checking:    a customer's bank account. Can go negative down to
#                overdraft_limit_cents (0 unless an admin approved a limit).
# - credit_card: the ledger side of a CreditCard. Its balance is minus what the
#                customer owes on the card.
# - loan:        the ledger side of a Loan. Its balance is minus the principal
#                the customer still owes.
# - system:      money from outside Kinko (card deposits).
# - revenue:     what Kinko earns (card fees, interest, late fees).
#
# Limits are configuration. Balances are never stored: see AccountRepository.
class Account < ApplicationRecord
  KINDS = %w[checking credit_card loan system revenue].freeze
  STATUSES = %w[active blocked].freeze
  # Blocked by unpaid debt: released automatically once everything is paid.
  # Any other reason was set by a person and only a person removes it.
  DEBT = "debt".freeze

  class RevenueAccountMissing < StandardError; end

  belongs_to :user
  has_many :ledger_entries, dependent: :restrict_with_exception
  has_one :credit_card, foreign_key: :checking_account_id, dependent: :restrict_with_exception, inverse_of: :checking_account
  has_many :loans, foreign_key: :checking_account_id, dependent: :restrict_with_exception, inverse_of: :checking_account

  validates :uuid, presence: true, uniqueness: true
  validates :status, presence: true, inclusion: { in: STATUSES }
  validates :kind, inclusion: { in: KINDS }
  validates :overdraft_limit_cents, inclusion: { in: ->(_) { Credit::Terms::OVERDRAFT_LIMITS } }

  scope :checking, -> { where(kind: "checking") }

  before_validation :generate_uuid, on: :create

  def self.revenue
    find_by(kind: "revenue") || raise(RevenueAccountMissing, "The Kinko revenue account does not exist (run bin/rails db:seed)")
  end

  def checking? = kind == "checking"
  def blocked? = status == "blocked"
  def blocked_by_debt? = blocked? && blocked_reason == DEBT

  def block!(reason)
    update!(status: "blocked", blocked_at: Time.current, blocked_reason: reason)
  end

  def unblock!
    update!(status: "active", blocked_at: nil, blocked_reason: nil)
  end

  # Derived from the ledger in one query.
  def balance_cents
    ledger_entries.sum("CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END").to_i
  end

  private

  def generate_uuid
    self.uuid ||= SecureRandom.uuid
  end
end
