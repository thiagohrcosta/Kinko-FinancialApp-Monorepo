# Credit card and overdraft (#137).
#
# No balance is stored anywhere here: limits are configuration, and what a
# customer owes always comes from the ledger. The invoice tables only say WHEN
# each part of the card's ledger debt is due.
class CreateCredit < ActiveRecord::Migration[8.1]
  LIMITS = "0, 100000, 200000, 400000, 500000, 1000000, 2000000".freeze

  def up
    change_table :accounts, bulk: true do |t|
      t.string :kind, null: false, default: "checking"
      t.bigint :overdraft_limit_cents, null: false, default: 0
      t.datetime :blocked_at
      t.string :blocked_reason
    end
    execute "UPDATE accounts SET status = 'active' WHERE status IS NULL OR status NOT IN ('active', 'blocked')"
    change_column_default :accounts, :status, from: nil, to: "active"
    change_column_null :accounts, :status, false
    mark_system_account
    add_index :accounts, :kind, unique: true, where: "kind = 'revenue'", name: "index_accounts_single_revenue"
    add_check_constraint :accounts, "kind IN ('checking', 'credit_card', 'system', 'revenue')", name: "accounts_kind_valid"
    add_check_constraint :accounts, "status IN ('active', 'blocked')", name: "accounts_status_valid"
    add_check_constraint :accounts, "(status = 'blocked') = (blocked_at IS NOT NULL AND blocked_reason IS NOT NULL)",
                         name: "accounts_blocked_has_reason"
    add_check_constraint :accounts, "overdraft_limit_cents IN (#{LIMITS})", name: "accounts_overdraft_limit_valid"
    add_check_constraint :accounts, "overdraft_limit_cents = 0 OR kind = 'checking'", name: "accounts_overdraft_only_checking"

    change_table :users, bulk: true do |t|
      t.string :role, null: false, default: "customer"
      # A store opts in to the Kinko card: 0 means it doesn't accept it.
      t.integer :card_max_installments, null: false, default: 0
      t.boolean :card_interest_free, null: false, default: true
    end
    add_check_constraint :users, "role IN ('customer', 'admin')", name: "users_role_valid"
    add_check_constraint :users, "card_max_installments BETWEEN 0 AND 12", name: "users_card_max_installments_valid"

    change_table :payment_requests, bulk: true do |t|
      t.integer :max_installments, null: false, default: 0
      t.boolean :interest_free_installments, null: false, default: true
      t.string :payment_method
      t.integer :installments
      t.bigint :interest_cents, null: false, default: 0
    end
    execute "UPDATE payment_requests SET payment_method = 'balance' WHERE status = 'paid'"
    add_check_constraint :payment_requests, "max_installments BETWEEN 0 AND 12", name: "payment_requests_max_installments_valid"
    add_check_constraint :payment_requests, "payment_method IN ('balance', 'credit_card')", name: "payment_requests_method_valid"
    add_check_constraint :payment_requests, "(status = 'paid') = (payment_method IS NOT NULL)", name: "payment_requests_paid_has_method"
    add_check_constraint :payment_requests,
                         "(installments IS NOT NULL) = (payment_method IS NOT NULL AND payment_method = 'credit_card')",
                         name: "payment_requests_installments_only_card"
    add_check_constraint :payment_requests, "interest_cents >= 0", name: "payment_requests_interest_valid"

    create_credit_tables
  end

  def down
    %i[card_authorizations credit_interest_accruals credit_card_invoice_payments credit_card_invoice_lines
       credit_card_invoices credit_card_purchases credit_cards credit_applications admin_audit_events].each { |t| drop_table t }
    %w[max_installments_valid method_valid paid_has_method installments_only_card interest_valid].each do |name|
      remove_check_constraint :payment_requests, name: "payment_requests_#{name}"
    end
    remove_columns :payment_requests, :max_installments, :interest_free_installments, :payment_method, :installments, :interest_cents
    remove_check_constraint :users, name: "users_role_valid"
    remove_check_constraint :users, name: "users_card_max_installments_valid"
    remove_columns :users, :role, :card_max_installments, :card_interest_free
    remove_index :accounts, name: "index_accounts_single_revenue"
    %w[kind_valid status_valid blocked_has_reason overdraft_limit_valid overdraft_only_checking].each do |name|
      remove_check_constraint :accounts, name: "accounts_#{name}"
    end
    change_column_null :accounts, :status, true
    change_column_default :accounts, :status, from: "active", to: nil
    remove_columns :accounts, :kind, :overdraft_limit_cents, :blocked_at, :blocked_reason
  end

  private

  # Databases seeded before this migration get their revenue account here; new
  # ones get it from db/seeds.rb.
  def mark_system_account
    uuid = ENV["SYSTEM_ACCOUNT_UUID"].presence or return

    execute "UPDATE accounts SET kind = 'system' WHERE uuid = #{quote(uuid)}"
    execute <<~SQL
      INSERT INTO accounts (user_id, uuid, status, kind, created_at, updated_at)
      SELECT user_id, gen_random_uuid(), 'active', 'revenue', now(), now() FROM accounts WHERE uuid = #{quote(uuid)}
    SQL
  end

  def create_credit_tables
    create_table :admin_audit_events do |t|
      t.references :admin, null: false, foreign_key: { to_table: :users }
      t.string :action, null: false
      t.string :subject_type, null: false
      t.bigint :subject_id, null: false
      t.jsonb :details, null: false, default: {}
      t.datetime :created_at, null: false
    end
    add_index :admin_audit_events, [ :subject_type, :subject_id ]

    create_table :credit_applications do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }
      t.references :user, null: false, foreign_key: true
      t.string :status, null: false, default: "pending"
      t.integer :due_day, null: false
      t.integer :score
      t.jsonb :score_details
      t.bigint :card_limit_cents
      t.bigint :overdraft_limit_cents
      t.string :decision_reason, limit: 500
      t.references :decided_by, foreign_key: { to_table: :users }
      t.datetime :decided_at
      t.timestamps
    end
    add_index :credit_applications, :public_id, unique: true
    add_index :credit_applications, :user_id, unique: true, where: "status = 'pending'", name: "index_credit_applications_one_pending"
    add_check_constraint :credit_applications, "status IN ('pending', 'approved', 'declined')", name: "credit_applications_status_valid"
    add_check_constraint :credit_applications, "due_day IN (5, 10, 15, 20, 25)", name: "credit_applications_due_day_valid"
    add_check_constraint :credit_applications,
                         "(status = 'pending') = (decided_at IS NULL) AND (decided_at IS NULL) = (decided_by_id IS NULL)",
                         name: "credit_applications_decided"

    create_table :credit_cards do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }
      t.references :checking_account, null: false, foreign_key: { to_table: :accounts }, index: { unique: true }
      t.references :ledger_account, null: false, foreign_key: { to_table: :accounts }, index: { unique: true }
      t.bigint :limit_cents, null: false
      t.integer :due_day, null: false
      t.boolean :autopay, null: false, default: false
      t.string :status, null: false, default: "active"
      t.string :blocked_reason
      t.timestamps
    end
    add_index :credit_cards, :public_id, unique: true
    add_check_constraint :credit_cards, "limit_cents IN (#{LIMITS})", name: "credit_cards_limit_valid"
    add_check_constraint :credit_cards, "due_day IN (5, 10, 15, 20, 25)", name: "credit_cards_due_day_valid"
    add_check_constraint :credit_cards, "(status = 'active' AND blocked_reason IS NULL) OR (status = 'blocked' AND blocked_reason IS NOT NULL)",
                         name: "credit_cards_status_valid"

    create_table :credit_card_purchases do |t|
      t.references :credit_card, null: false, foreign_key: true
      t.references :payment_request, null: false, foreign_key: true, index: { unique: true }
      t.bigint :amount_cents, null: false
      t.bigint :interest_cents, null: false, default: 0
      t.integer :installments, null: false
      t.timestamps
    end
    add_check_constraint :credit_card_purchases, "amount_cents > 0 AND interest_cents >= 0 AND installments BETWEEN 1 AND 12",
                         name: "credit_card_purchases_valid"

    create_table :credit_card_invoices do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }
      t.references :credit_card, null: false, foreign_key: true
      t.date :closes_on, null: false
      t.date :due_on, null: false
      t.string :status, null: false, default: "open"
      t.datetime :paid_at
      t.timestamps
    end
    add_index :credit_card_invoices, :public_id, unique: true
    add_index :credit_card_invoices, [ :credit_card_id, :due_on ], unique: true
    add_check_constraint :credit_card_invoices, "status IN ('open', 'closed', 'overdue', 'paid')", name: "credit_card_invoices_status_valid"
    add_check_constraint :credit_card_invoices, "closes_on < due_on", name: "credit_card_invoices_closes_before_due"

    # Append-only. The sign comes from the kind (CreditCardInvoiceLine::CREDITS).
    create_table :credit_card_invoice_lines do |t|
      t.references :credit_card_invoice, null: false, foreign_key: true
      t.references :credit_card_purchase, foreign_key: true
      t.string :kind, null: false
      t.bigint :amount_cents, null: false
      t.integer :installment_number
      t.string :description, null: false
      t.datetime :created_at, null: false
    end
    add_index :credit_card_invoice_lines, :credit_card_invoice_id, unique: true, where: "kind = 'late_fee'",
              name: "index_credit_card_invoice_lines_one_late_fee"
    add_index :credit_card_invoice_lines, [ :credit_card_purchase_id, :installment_number ], unique: true,
              where: "kind = 'installment'", name: "index_credit_card_invoice_lines_one_per_installment"
    add_check_constraint :credit_card_invoice_lines, "amount_cents > 0", name: "credit_card_invoice_lines_amount_positive"
    add_check_constraint :credit_card_invoice_lines,
                         "kind IN ('installment', 'late_fee', 'interest', 'refund', 'carried_out', 'carried_in')",
                         name: "credit_card_invoice_lines_kind_valid"

    create_table :credit_card_invoice_payments do |t|
      t.references :credit_card_invoice, null: false, foreign_key: true
      t.bigint :amount_cents, null: false
      t.string :source, null: false
      t.string :transaction_id, null: false
      t.string :idempotency_key
      t.datetime :created_at, null: false
    end
    add_index :credit_card_invoice_payments, :transaction_id, unique: true
    add_index :credit_card_invoice_payments, [ :credit_card_invoice_id, :idempotency_key ], unique: true,
              where: "idempotency_key IS NOT NULL", name: "index_credit_card_invoice_payments_on_idempotency_key"
    add_check_constraint :credit_card_invoice_payments, "amount_cents > 0", name: "credit_card_invoice_payments_amount_positive"
    add_check_constraint :credit_card_invoice_payments, "source IN ('manual', 'autopay', 'settlement')",
                         name: "credit_card_invoice_payments_source_valid"

    # One row per day of interest, on a negative account OR on an overdue
    # invoice. `remainder` is the fraction of a cent carried to the next day, in
    # units of 1/300,000 cent.
    create_table :credit_interest_accruals do |t|
      t.references :account, foreign_key: true
      t.references :credit_card_invoice, foreign_key: true
      t.date :accrued_on, null: false
      t.bigint :base_cents, null: false
      t.integer :rate_bps, null: false
      t.bigint :interest_cents, null: false
      t.bigint :remainder, null: false
      t.datetime :created_at, null: false
    end
    add_index :credit_interest_accruals, [ :account_id, :accrued_on ], unique: true, where: "account_id IS NOT NULL"
    add_index :credit_interest_accruals, [ :credit_card_invoice_id, :accrued_on ], unique: true,
              where: "credit_card_invoice_id IS NOT NULL", name: "index_credit_interest_accruals_on_invoice_and_day"
    add_check_constraint :credit_interest_accruals, "(account_id IS NULL) <> (credit_card_invoice_id IS NULL)",
                         name: "credit_interest_accruals_one_subject"

    create_table :card_authorizations do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }
      t.references :payment_request, null: false, foreign_key: true
      t.references :credit_card, null: false, foreign_key: true
      t.integer :installments, null: false
      t.string :status, null: false, default: "awaiting_code"
      t.integer :attempts, null: false, default: 0
      t.string :failure_code
      t.datetime :code_expires_at, null: false
      t.datetime :approval_expires_at
      t.timestamps
    end
    add_index :card_authorizations, :public_id, unique: true
    add_index :card_authorizations, [ :credit_card_id, :created_at ]
    add_check_constraint :card_authorizations,
                         "status IN ('awaiting_code', 'awaiting_approval', 'approved', 'denied', 'expired', 'failed')",
                         name: "card_authorizations_status_valid"
    add_check_constraint :card_authorizations, "installments BETWEEN 1 AND 12", name: "card_authorizations_installments_valid"
  end
end
