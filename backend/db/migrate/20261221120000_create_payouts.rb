# Merchant payouts (#132): a business sends money from its Kinko balance to
# another Kinko account, server-to-server, with an API key.
class CreatePayouts < ActiveRecord::Migration[8.1]
  def change
    create_table :payouts do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }
      t.references :merchant_account, null: false, foreign_key: { to_table: :accounts }
      t.references :destination_account, null: false, foreign_key: { to_table: :accounts }
      t.references :merchant_api_key, foreign_key: true
      t.bigint :amount_cents, null: false
      t.string :currency, null: false
      t.string :description, null: false, limit: 140
      t.string :external_reference, limit: 100
      t.jsonb :metadata, null: false, default: {}
      t.boolean :livemode, null: false, default: true
      # "pending" only exists inside the transaction that creates the payout.
      t.string :status, null: false, default: "pending"
      t.string :failure_code
      t.datetime :paid_at
      # Required: without it a retried request would pay twice.
      t.string :idempotency_key, null: false
      t.string :request_fingerprint, null: false
      t.timestamps
    end
    add_index :payouts, :public_id, unique: true
    add_index :payouts, [ :merchant_account_id, :livemode, :idempotency_key ], unique: true,
              name: "index_payouts_on_merchant_mode_and_idempotency_key"
    add_check_constraint :payouts, "amount_cents > 0", name: "payouts_amount_positive"
    add_check_constraint :payouts, "merchant_account_id <> destination_account_id", name: "payouts_accounts_differ"
    add_check_constraint :payouts, "status IN ('pending', 'paid', 'failed')", name: "payouts_status_valid"
    add_check_constraint :payouts, "(status = 'paid') = (paid_at IS NOT NULL)", name: "payouts_paid_at_matches_status"
  end
end
