# A personal loan or a financing.
#
# requested         the client asked; a manager has to answer
# pending_approval  above the account manager's authority: a general manager decides
# offered           waiting for the client, until offer_expires_at
# active            accepted and paid out; the debt is the ledger account's balance
# paid              nothing left to pay
# declined / refused / expired   Kinko said no / the client said no / nobody answered
class Loan < ApplicationRecord
  OPEN_PROPOSALS = %w[requested pending_approval offered].freeze
  STATUSES = (OPEN_PROPOSALS + %w[active paid declined refused expired]).freeze

  enum :status, STATUSES.index_by(&:itself), validate: true

  belongs_to :checking_account, class_name: "Account", inverse_of: :loans
  belongs_to :ledger_account, class_name: "Account", optional: true
  belongs_to :manager, class_name: "User", optional: true
  belongs_to :decided_by, class_name: "User", optional: true
  has_many :installments, -> { order(:number) }, class_name: "LoanInstallment", dependent: :restrict_with_exception, inverse_of: :loan

  validates :kind, inclusion: { in: ->(_) { Credit::LoanTerms::PRODUCTS.keys } }
  validates :purpose, presence: true, length: { maximum: 140 }
  validates :decision_reason, length: { maximum: 500 }

  scope :of, ->(user) { joins(:checking_account).where(accounts: { user_id: user }) }
  scope :lapsed, -> { offered.where(offer_expires_at: ..Time.current) }
  scope :awaiting_client, -> { offered.where("loans.offer_expires_at > ?", Time.current) }

  def client = checking_account.user
  def open_proposal? = OPEN_PROPOSALS.include?(status) && !lapsed?

  # Derived from the ledger. Interest is not debt until its installment is paid.
  def outstanding_cents = ledger_account ? -ledger_account.balance_cents : 0

  def lapsed? = offered? && offer_expires_at.past?

  # What the client would sign today, or signed.
  def plan = Credit::LoanPlan.new(principal_cents: principal_cents, months: months, monthly_rate_bps: monthly_rate_bps)

  def unpaid_installments = installments.reject(&:paid?)

  # Paying today: overdue and current installments in full, the rest without interest.
  def payoff_cents(today = Date.current) = Credit::PayLoan.payoff_parts(self, today).sum(&:total_cents)

  # The part of the payout that goes straight to an overdraft in use and to
  # overdue invoices: the client must know before accepting.
  def settles_first_cents = [ Credit::SettleDebt.new.due_cents(account: checking_account), principal_cents ].min

  def summary_json
    { id: public_id, kind: kind, purpose: purpose, principal_cents: principal_cents, months: months,
      monthly_rate_bps: monthly_rate_bps, installment_cents: plan.installment_cents, total_cents: plan.total_cents,
      interest_cents: plan.interest_cents, outstanding_cents: outstanding_cents, autopay: autopay,
      offer_expires_at: (offer_expires_at&.iso8601 if offered?), activated_at: activated_at&.iso8601, paid_at: paid_at&.iso8601,
      created_at: created_at.iso8601 }
  end

  # The client never sees who decided, or that a proposal went to a general manager.
  def as_customer_json
    visible = pending_approval? ? "requested" : status
    visible = "expired" if lapsed?
    summary_json.merge(status: visible, reason: (decision_reason if declined?), payoff_cents: (payoff_cents if active?),
                       settles_first_cents: (settles_first_cents if open_proposal?),
                       installments: installments.map(&:as_customer_json))
  end

  def as_staff_json
    unpaid = unpaid_installments
    summary_json.merge(status: lapsed? ? "expired" : status, client: { id: client.id, name: client.display_name },
                       manager: manager&.full_name, decided_by: decided_by&.full_name, decision_reason: decision_reason,
                       installments_paid: installments.size - unpaid.size, next_due_on: unpaid.first&.due_on&.iso8601,
                       overdue_cents: unpaid.select(&:overdue?).sum(&:amount_due_cents))
  end
end
