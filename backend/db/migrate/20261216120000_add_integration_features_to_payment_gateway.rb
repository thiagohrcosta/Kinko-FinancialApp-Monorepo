# What a third-party store needs to use Kinko as a payment method:
# test mode, hosted checkout redirects, refunds, stricter idempotency and
# webhook secret rotation without downtime.
class AddIntegrationFeaturesToPaymentGateway < ActiveRecord::Migration[8.1]
  def change
    # Test mode (#54): a key and the charges it creates are either live or test.
    # Test charges never write ledger entries.
    add_column :merchant_api_keys, :livemode, :boolean, null: false, default: true
    # "kinko_sk_live_" / "kinko_sk_test_" (nil: legacy "kinko_sk_" live key), for the masked key.
    add_column :merchant_api_keys, :token_prefix, :string
    add_column :payment_requests, :livemode, :boolean, null: false, default: true

    # Hosted checkout (#57): where the customer is sent back after paying or giving up.
    add_column :payment_requests, :success_url, :string, limit: 2000
    add_column :payment_requests, :cancel_url, :string, limit: 2000

    # Idempotency (#51): SHA-256 of the normalized create parameters.
    add_column :payment_requests, :request_fingerprint, :string

    # A live and a test integration may use the same order ids as idempotency keys.
    remove_index :payment_requests, name: "index_payment_requests_on_merchant_and_idempotency_key"
    add_index :payment_requests, [ :merchant_account_id, :livemode, :idempotency_key ], unique: true,
              where: "idempotency_key IS NOT NULL", name: "index_payment_requests_on_merchant_mode_and_idempotency_key"

    # Test charges are paid by a simulation, without a payer account.
    remove_check_constraint :payment_requests, name: "payment_requests_paid_has_payer"
    add_check_constraint :payment_requests,
                         "status <> 'paid' OR (paid_at IS NOT NULL AND (payer_account_id IS NOT NULL OR NOT livemode))",
                         name: "payment_requests_paid_has_payer"

    # Refunds (#56). The sum of refunds can never exceed the amount paid:
    # amount_refunded_cents is only changed with the charge row locked.
    add_column :payment_requests, :amount_refunded_cents, :bigint, null: false, default: 0
    add_check_constraint :payment_requests, "amount_refunded_cents >= 0 AND amount_refunded_cents <= amount_cents",
                         name: "payment_requests_amount_refunded_valid"
    add_check_constraint :payment_requests, "amount_refunded_cents = 0 OR status = 'paid'",
                         name: "payment_requests_refunds_only_when_paid"

    create_table :refunds do |t|
      t.uuid :public_id, null: false, default: -> { "gen_random_uuid()" }
      t.references :payment_request, null: false, foreign_key: true
      t.bigint :amount_cents, null: false
      t.string :reason, limit: 140
      t.string :status, null: false, default: "succeeded"
      t.boolean :livemode, null: false, default: true
      t.string :idempotency_key
      t.string :request_fingerprint
      t.timestamps
    end
    add_index :refunds, :public_id, unique: true
    add_index :refunds, [ :payment_request_id, :idempotency_key ], unique: true, where: "idempotency_key IS NOT NULL"
    add_check_constraint :refunds, "amount_cents > 0", name: "refunds_amount_positive"
    add_check_constraint :refunds, "status IN ('succeeded')", name: "refunds_status_valid"

    # Webhook secret rotation (#49): the previous secret keeps signing for a
    # grace period, so a merchant can deploy the new one without downtime.
    add_column :webhook_endpoints, :previous_signing_secret, :string
    add_column :webhook_endpoints, :previous_secret_expires_at, :datetime
  end
end
