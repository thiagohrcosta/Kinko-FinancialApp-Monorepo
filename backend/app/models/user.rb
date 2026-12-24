class User < ApplicationRecord
  # Include default devise modules. Others available are:
  # :confirmable, :lockable, :timeoutable, :trackable and :omniauthable
  devise :database_authenticatable, :registerable,
         :recoverable, :rememberable, :validatable

  has_many :accounts, dependent: :destroy
  has_many :merchant_api_keys, dependent: :destroy
  has_one :webhook_endpoint, dependent: :destroy
  has_many :credit_applications, dependent: :restrict_with_exception

  # Portfolio: the employee who looks after this client, and the other way round.
  belongs_to :account_manager, class_name: "User", optional: true
  has_many :clients, class_name: "User", foreign_key: :account_manager_id, dependent: :nullify, inverse_of: :account_manager
  has_many :access_block_requests, dependent: :restrict_with_exception
  has_many :client_interactions, foreign_key: :client_id, dependent: :restrict_with_exception, inverse_of: :client

  USER_TYPES = %w[individual business].freeze
  # Never accepted at sign-up. admin and general_manager are only given on the
  # server (bin/rails "admin:promote[email]", "staff:promote[email,role]");
  # a general manager can hire account managers (Staff::Team).
  ROLES = %w[customer admin account_manager general_manager].freeze
  STAFF_ROLES = (ROLES - %w[customer]).freeze
  # Internal to Kinko: never in what the person's own apps receive.
  INTERNAL_ATTRIBUTES = %i[access_blocked_at access_blocked_reason session_version account_manager_id].freeze

  validates :email, presence: true, uniqueness: true
  validates :password, presence: true, length: { minimum: 6 }, if: :password_required?

  validates :full_name, presence: true
  validates :user_type, presence: true, inclusion: { in: USER_TYPES }
  validates :role, inclusion: { in: ROLES }
  # The store's defaults for charges that don't say otherwise (0: no card).
  validates :card_max_installments, inclusion: { in: 0..12 }
  validates :business_name, presence: true, if: :business?
  validates :business_sector, presence: true, if: :business?
  validates :address_street, presence: true
  validates :address_number, presence: true
  # Sign-up only: legacy users may have no neighborhood and must still be
  # saveable (e.g. Devise password reset).
  validates :address_neighborhood, presence: true, on: :create
  validates :address_city, presence: true
  validates :address_state, presence: true
  validates :address_zip_code, presence: true

  # Everyone a manager can look after: no employees, no Kinko system user.
  scope :clients, -> { where(role: "customer").where.not(id: Account.where(kind: %w[system revenue]).select(:user_id)) }

  after_create :create_default_account

  def business?
    user_type == "business"
  end

  def admin?
    role == "admin"
  end

  def account_manager? = role == "account_manager"
  def general_manager? = role == "general_manager"

  # The user that owns Kinko's own ledger accounts.
  def internal? = accounts.exists?(kind: %w[system revenue])

  # The login, not the bank account (see Staff::AccessControl).
  def access_blocked? = access_blocked_at.present?

  # Devise asks this too, in case its own routes are ever used to sign in.
  def active_for_authentication? = super && !access_blocked?

  def session_token
    JsonWebToken.encode(user_id: id, sv: session_version)
  end

  # Tokens from before session_version existed count as version 0.
  def session_current?(claims) = claims[:sv].to_i == session_version

  def serializable_hash(options = nil)
    options = (options || {}).dup
    options[:except] = Array(options[:except]) + INTERNAL_ATTRIBUTES
    super(options)
  end

  # The bank account. A credit card's ledger account is never returned here.
  def primary_account
    accounts.checking.order(:id).first
  end

  def credit_card
    primary_account&.credit_card
  end

  def display_name
    business? && business_name.present? ? business_name : full_name
  end

  private

  def password_required?
    new_record? || password.present? || password_confirmation.present?
  end

  def create_default_account
    Accounts::CreateAccount.new.call(user: self)
  end
end
