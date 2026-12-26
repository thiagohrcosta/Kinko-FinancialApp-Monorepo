# Staff roles, client portfolios, login blocks and loans (#156).
#
# No balance is stored here either: what a client still owes on a loan is the
# balance of the loan's ledger account. loan_installments only says WHEN each
# part is due.
class CreateStaffWorkspaces < ActiveRecord::Migration[8.1]
  ROLES = "'customer', 'admin', 'account_manager', 'general_manager'".freeze
  KINDS = "'checking', 'credit_card', 'loan', 'system', 'revenue'".freeze

  def up
    replace_check :users, "role IN (#{ROLES})", "users_role_valid"
    replace_check :accounts, "kind IN (#{KINDS})", "accounts_kind_valid"

    change_table :users, bulk: true do |t|
      t.datetime :access_blocked_at
      t.string :access_blocked_reason, limit: 500
      # Sessions carry it: raising it ends every session issued before.
      t.integer :session_version, null: false, default: 0
      t.references :account_manager, foreign_key: { to_table: :users }
    end
    add_index :users, :role
    add_check_constraint :users, "(access_blocked_at IS NULL) = (access_blocked_reason IS NULL)", name: "users_access_block_has_reason"
    add_check_constraint :users, "account_manager_id <> id", name: "users_not_own_account_manager"

    # An approval above the account manager's authority waits here for a general manager.
    change_table :credit_applications, bulk: true do |t|
      t.references :escalated_by, foreign_key: { to_table: :users }
      t.datetime :escalated_at
      t.bigint :proposed_card_limit_cents
      t.bigint :proposed_overdraft_limit_cents
      t.string :proposal_reason, limit: 500
    end

    create_table :access_block_requests do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }, index: { unique: true }
      t.references :user, null: false, foreign_key: true
      t.references :requested_by, null: false, foreign_key: { to_table: :users }
      t.string :reason, null: false, limit: 500
      t.string :status, null: false, default: "pending"
      t.references :decided_by, foreign_key: { to_table: :users }
      t.datetime :decided_at
      t.string :decision_reason, limit: 500
      t.timestamps
    end
    add_index :access_block_requests, :user_id, unique: true, where: "status = 'pending'", name: "index_access_block_requests_one_pending"
    add_check_constraint :access_block_requests, "status IN ('pending', 'approved', 'rejected')", name: "access_block_requests_status_valid"
    add_check_constraint :access_block_requests,
                         "(status = 'pending') = (decided_at IS NULL) AND (decided_at IS NULL) = (decided_by_id IS NULL)",
                         name: "access_block_requests_decided"

    create_table :client_interactions do |t|
      t.references :client, null: false, foreign_key: { to_table: :users }
      t.references :author, null: false, foreign_key: { to_table: :users }
      t.string :kind, null: false
      t.string :body, null: false, limit: 2000
      t.date :follow_up_on
      t.datetime :follow_up_done_at
      t.bigint :promised_cents
      t.timestamps
    end
    add_index :client_interactions, :follow_up_on, where: "follow_up_on IS NOT NULL AND follow_up_done_at IS NULL",
                                                   name: "index_client_interactions_open_follow_ups"
    add_check_constraint :client_interactions, "kind IN ('note', 'call', 'email', 'meeting', 'collection')", name: "client_interactions_kind_valid"
    add_check_constraint :client_interactions, "promised_cents IS NULL OR (promised_cents > 0 AND kind = 'collection')",
                         name: "client_interactions_promise_valid"

    create_loans
  end

  def down
    if [ "accounts WHERE kind = 'loan'", "users WHERE role LIKE '%_manager' OR access_blocked_at IS NOT NULL", "loans", "client_interactions", "access_block_requests" ]
       .any? { |rows| select_value("SELECT 1 FROM #{rows} LIMIT 1") }
      raise ActiveRecord::IrreversibleMigration, "There are loans, staff users, blocked logins or contacts: they would be lost"
    end

    %i[loan_installments loans client_interactions access_block_requests].each { |table| drop_table table }
    remove_reference :credit_applications, :escalated_by, foreign_key: { to_table: :users }
    remove_columns :credit_applications, :escalated_at, :proposed_card_limit_cents, :proposed_overdraft_limit_cents, :proposal_reason
    remove_check_constraint :users, name: "users_access_block_has_reason"
    remove_check_constraint :users, name: "users_not_own_account_manager"
    remove_index :users, :role
    remove_reference :users, :account_manager, foreign_key: { to_table: :users }
    remove_columns :users, :access_blocked_at, :access_blocked_reason, :session_version
    replace_check :users, "role IN ('customer', 'admin')", "users_role_valid"
    replace_check :accounts, "kind IN ('checking', 'credit_card', 'system', 'revenue')", "accounts_kind_valid"
  end

  private

  def replace_check(table, expression, name)
    remove_check_constraint table, name: name
    add_check_constraint table, expression, name: name
  end

  def create_loans
    create_table :loans do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }, index: { unique: true }
      t.references :checking_account, null: false, foreign_key: { to_table: :accounts }
      t.references :ledger_account, foreign_key: { to_table: :accounts }, index: { unique: true }
      # Who closed it with the client; empty until a manager takes a client's request.
      t.references :manager, foreign_key: { to_table: :users }
      t.references :decided_by, foreign_key: { to_table: :users }
      t.string :kind, null: false
      t.string :purpose, null: false, limit: 140
      t.bigint :principal_cents, null: false
      t.integer :months, null: false
      t.integer :monthly_rate_bps, null: false
      t.string :status, null: false
      t.boolean :autopay, null: false, default: false
      t.string :decision_reason, limit: 500
      t.datetime :offer_expires_at
      t.datetime :activated_at
      t.datetime :paid_at
      t.timestamps
    end
    add_index :loans, :checking_account_id, unique: true, where: "status IN ('requested', 'pending_approval', 'offered')",
                                            name: "index_loans_one_open_proposal"
    add_check_constraint :loans, "kind IN ('personal', 'financing')", name: "loans_kind_valid"
    add_check_constraint :loans, "principal_cents > 0 AND months BETWEEN 1 AND 60 AND monthly_rate_bps >= 0", name: "loans_terms_valid"
    add_check_constraint :loans,
                         "status IN ('requested', 'pending_approval', 'offered', 'active', 'paid', 'declined', 'refused', 'expired')",
                         name: "loans_status_valid"
    add_check_constraint :loans, "(status IN ('active', 'paid')) = (ledger_account_id IS NOT NULL AND activated_at IS NOT NULL)",
                         name: "loans_active_has_ledger_account"
    add_check_constraint :loans, "status <> 'offered' OR offer_expires_at IS NOT NULL", name: "loans_offer_expires"

    create_table :loan_installments do |t|
      t.references :loan, null: false, foreign_key: true, index: false
      t.integer :number, null: false
      t.date :due_on, null: false
      t.bigint :principal_cents, null: false
      t.bigint :interest_cents, null: false
      t.datetime :paid_at
      # What was really charged: less interest when paid off early, more when late.
      t.bigint :interest_paid_cents
      t.bigint :late_charges_cents
      t.string :transaction_id
      t.timestamps
    end
    add_index :loan_installments, [ :loan_id, :number ], unique: true
    add_index :loan_installments, :due_on, where: "paid_at IS NULL", name: "index_loan_installments_unpaid_by_due_date"
    add_check_constraint :loan_installments, "principal_cents > 0 AND interest_cents >= 0", name: "loan_installments_amounts_valid"
    add_check_constraint :loan_installments,
                         "(paid_at IS NULL) = (transaction_id IS NULL) AND (paid_at IS NULL) = (interest_paid_cents IS NULL) " \
                         "AND (paid_at IS NULL) = (late_charges_cents IS NULL)", name: "loan_installments_paid_complete"
  end
end
