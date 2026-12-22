# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_21_120000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "accounts", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "status"
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.string "uuid", null: false
    t.index ["user_id"], name: "index_accounts_on_user_id"
    t.index ["uuid"], name: "index_accounts_on_uuid", unique: true
  end

  create_table "ledger_entries", force: :cascade do |t|
    t.bigint "account_id", null: false
    t.bigint "amount_cents", null: false
    t.datetime "created_at", null: false
    t.string "currency", null: false
    t.string "description"
    t.string "entry_type", null: false
    t.string "reference"
    t.string "transaction_id"
    t.datetime "updated_at", null: false
    t.index ["account_id", "reference"], name: "index_ledger_entries_on_account_and_reference", unique: true, where: "(reference IS NOT NULL)"
    t.index ["account_id", "transaction_id"], name: "index_ledger_entries_on_account_and_transaction_id", unique: true, where: "(transaction_id IS NOT NULL)"
    t.index ["account_id"], name: "index_ledger_entries_on_account_id"
    t.index ["transaction_id"], name: "index_ledger_entries_on_transaction_id"
    t.check_constraint "amount_cents > 0", name: "ledger_entries_amount_positive"
    t.check_constraint "entry_type::text = ANY (ARRAY['credit'::character varying::text, 'debit'::character varying::text])", name: "ledger_entries_entry_type_valid"
  end

  create_table "merchant_api_keys", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "last4", null: false
    t.datetime "last_used_at"
    t.string "name", null: false
    t.datetime "revoked_at"
    t.string "token_digest", null: false
    t.datetime "updated_at", null: false
    t.bigint "user_id", null: false
    t.boolean "livemode", default: true, null: false
    t.string "token_prefix"
    t.index ["token_digest"], name: "index_merchant_api_keys_on_token_digest", unique: true
    t.index ["user_id"], name: "index_merchant_api_keys_on_user_id"
  end

  create_table "payment_requests", force: :cascade do |t|
    t.bigint "amount_cents", null: false
    t.datetime "canceled_at"
    t.string "code", null: false
    t.datetime "created_at", null: false
    t.string "currency", null: false
    t.string "description", null: false
    t.datetime "expires_at", null: false
    t.string "external_reference"
    t.bigint "fee_cents", default: 0, null: false
    t.string "idempotency_key"
    t.bigint "merchant_account_id", null: false
    t.bigint "merchant_api_key_id"
    t.jsonb "metadata", default: {}, null: false
    t.datetime "paid_at"
    t.bigint "payer_account_id"
    t.uuid "public_id", default: -> { "gen_random_uuid()" }, null: false
    t.string "status", default: "pending", null: false
    t.datetime "updated_at", null: false
    t.boolean "livemode", default: true, null: false
    t.string "success_url", limit: 2000
    t.string "cancel_url", limit: 2000
    t.string "request_fingerprint"
    t.bigint "amount_refunded_cents", default: 0, null: false
    t.index ["code"], name: "index_payment_requests_on_code", unique: true
    t.index ["merchant_account_id", "livemode", "idempotency_key"], name: "index_payment_requests_on_merchant_mode_and_idempotency_key", unique: true, where: "(idempotency_key IS NOT NULL)"
    t.index ["merchant_account_id"], name: "index_payment_requests_on_merchant_account_id"
    t.index ["merchant_api_key_id"], name: "index_payment_requests_on_merchant_api_key_id"
    t.index ["payer_account_id"], name: "index_payment_requests_on_payer_account_id"
    t.index ["public_id"], name: "index_payment_requests_on_public_id", unique: true
    t.index ["status", "expires_at"], name: "index_payment_requests_on_status_and_expires_at"
    t.check_constraint "amount_cents > 0", name: "payment_requests_amount_positive"
    t.check_constraint "amount_refunded_cents = 0 OR status::text = 'paid'::text", name: "payment_requests_refunds_only_when_paid"
    t.check_constraint "amount_refunded_cents >= 0 AND amount_refunded_cents <= amount_cents", name: "payment_requests_amount_refunded_valid"
    t.check_constraint "fee_cents >= 0 AND fee_cents <= amount_cents", name: "payment_requests_fee_valid"
    t.check_constraint "status::text <> 'paid'::text OR paid_at IS NOT NULL AND (payer_account_id IS NOT NULL OR NOT livemode)", name: "payment_requests_paid_has_payer"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying::text, 'paid'::character varying::text, 'canceled'::character varying::text, 'expired'::character varying::text])", name: "payment_requests_status_valid"
  end

  create_table "payouts", force: :cascade do |t|
    t.bigint "amount_cents", null: false
    t.datetime "created_at", null: false
    t.string "currency", null: false
    t.string "description", limit: 140, null: false
    t.bigint "destination_account_id", null: false
    t.string "external_reference", limit: 100
    t.string "failure_code"
    t.string "idempotency_key", null: false
    t.boolean "livemode", default: true, null: false
    t.bigint "merchant_account_id", null: false
    t.bigint "merchant_api_key_id"
    t.jsonb "metadata", default: {}, null: false
    t.datetime "paid_at"
    t.uuid "public_id", default: -> { "gen_random_uuid()" }, null: false
    t.string "request_fingerprint", null: false
    t.string "status", default: "pending", null: false
    t.datetime "updated_at", null: false
    t.index ["destination_account_id"], name: "index_payouts_on_destination_account_id"
    t.index ["merchant_account_id", "livemode", "idempotency_key"], name: "index_payouts_on_merchant_mode_and_idempotency_key", unique: true
    t.index ["merchant_account_id"], name: "index_payouts_on_merchant_account_id"
    t.index ["merchant_api_key_id"], name: "index_payouts_on_merchant_api_key_id"
    t.index ["public_id"], name: "index_payouts_on_public_id", unique: true
    t.check_constraint "(status::text = 'paid'::text) = (paid_at IS NOT NULL)", name: "payouts_paid_at_matches_status"
    t.check_constraint "amount_cents > 0", name: "payouts_amount_positive"
    t.check_constraint "merchant_account_id <> destination_account_id", name: "payouts_accounts_differ"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying::text, 'paid'::character varying::text, 'failed'::character varying::text])", name: "payouts_status_valid"
  end

  create_table "refunds", force: :cascade do |t|
    t.uuid "public_id", default: -> { "gen_random_uuid()" }, null: false
    t.bigint "payment_request_id", null: false
    t.bigint "amount_cents", null: false
    t.string "reason", limit: 140
    t.string "status", default: "succeeded", null: false
    t.boolean "livemode", default: true, null: false
    t.string "idempotency_key"
    t.string "request_fingerprint"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["payment_request_id", "idempotency_key"], name: "index_refunds_on_payment_request_id_and_idempotency_key", unique: true, where: "(idempotency_key IS NOT NULL)"
    t.index ["payment_request_id"], name: "index_refunds_on_payment_request_id"
    t.index ["public_id"], name: "index_refunds_on_public_id", unique: true
    t.check_constraint "amount_cents > 0", name: "refunds_amount_positive"
    t.check_constraint "status::text = 'succeeded'::text", name: "refunds_status_valid"
  end

  create_table "solid_cable_messages", force: :cascade do |t|
    t.binary "channel", null: false
    t.bigint "channel_hash", null: false
    t.datetime "created_at", null: false
    t.binary "payload", null: false
    t.index ["channel"], name: "index_solid_cable_messages_on_channel"
    t.index ["channel_hash"], name: "index_solid_cable_messages_on_channel_hash"
    t.index ["created_at"], name: "index_solid_cable_messages_on_created_at"
  end

  create_table "solid_cache_entries", force: :cascade do |t|
    t.integer "byte_size", null: false
    t.datetime "created_at", null: false
    t.binary "key", null: false
    t.bigint "key_hash", null: false
    t.binary "value", null: false
    t.index ["byte_size"], name: "index_solid_cache_entries_on_byte_size"
    t.index ["key_hash", "byte_size"], name: "index_solid_cache_entries_on_key_hash_and_byte_size"
    t.index ["key_hash"], name: "index_solid_cache_entries_on_key_hash", unique: true
  end

  create_table "solid_queue_batch_executions", force: :cascade do |t|
    t.bigint "batch_id", null: false
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.index ["batch_id"], name: "index_solid_queue_batch_executions_on_batch_id"
    t.index ["job_id"], name: "index_solid_queue_batch_executions_on_job_id", unique: true
  end

  create_table "solid_queue_batches", force: :cascade do |t|
    t.string "active_job_batch_id"
    t.integer "completed_jobs", default: 0, null: false
    t.datetime "created_at", null: false
    t.string "description"
    t.datetime "enqueued_at"
    t.datetime "failed_at"
    t.integer "failed_jobs", default: 0, null: false
    t.datetime "finished_at"
    t.text "metadata"
    t.text "on_failure"
    t.text "on_finish"
    t.text "on_success"
    t.integer "total_jobs", default: 0, null: false
    t.datetime "updated_at", null: false
    t.index ["active_job_batch_id"], name: "index_solid_queue_batches_on_active_job_batch_id", unique: true
    t.index ["finished_at"], name: "index_solid_queue_batches_on_finished_at"
  end

  create_table "solid_queue_blocked_executions", force: :cascade do |t|
    t.string "concurrency_key", null: false
    t.datetime "created_at", null: false
    t.datetime "expires_at", null: false
    t.bigint "job_id", null: false
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.index ["concurrency_key", "priority", "job_id"], name: "index_solid_queue_blocked_executions_for_release"
    t.index ["expires_at", "concurrency_key"], name: "index_solid_queue_blocked_executions_for_maintenance"
    t.index ["job_id"], name: "index_solid_queue_blocked_executions_on_job_id", unique: true
  end

  create_table "solid_queue_claimed_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.bigint "process_id"
    t.index ["job_id"], name: "index_solid_queue_claimed_executions_on_job_id", unique: true
    t.index ["process_id", "job_id"], name: "index_solid_queue_claimed_executions_on_process_id_and_job_id"
  end

  create_table "solid_queue_failed_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.text "error"
    t.bigint "job_id", null: false
    t.index ["job_id"], name: "index_solid_queue_failed_executions_on_job_id", unique: true
  end

  create_table "solid_queue_jobs", force: :cascade do |t|
    t.string "active_job_id"
    t.text "arguments"
    t.bigint "batch_id"
    t.string "class_name", null: false
    t.string "concurrency_key"
    t.datetime "created_at", null: false
    t.datetime "finished_at"
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.datetime "scheduled_at"
    t.datetime "updated_at", null: false
    t.index ["active_job_id"], name: "index_solid_queue_jobs_on_active_job_id"
    t.index ["batch_id"], name: "index_solid_queue_jobs_on_batch_id"
    t.index ["class_name"], name: "index_solid_queue_jobs_on_class_name"
    t.index ["finished_at"], name: "index_solid_queue_jobs_on_finished_at"
    t.index ["queue_name", "finished_at"], name: "index_solid_queue_jobs_for_filtering"
    t.index ["scheduled_at", "finished_at"], name: "index_solid_queue_jobs_for_alerting"
  end

  create_table "solid_queue_pauses", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "queue_name", null: false
    t.index ["queue_name"], name: "index_solid_queue_pauses_on_queue_name", unique: true
  end

  create_table "solid_queue_processes", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "hostname"
    t.string "kind", null: false
    t.datetime "last_heartbeat_at", null: false
    t.text "metadata"
    t.string "name", null: false
    t.integer "pid", null: false
    t.bigint "supervisor_id"
    t.index ["last_heartbeat_at"], name: "index_solid_queue_processes_on_last_heartbeat_at"
    t.index ["name", "supervisor_id"], name: "index_solid_queue_processes_on_name_and_supervisor_id", unique: true
    t.index ["supervisor_id"], name: "index_solid_queue_processes_on_supervisor_id"
  end

  create_table "solid_queue_ready_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.index ["job_id"], name: "index_solid_queue_ready_executions_on_job_id", unique: true
    t.index ["priority", "job_id"], name: "index_solid_queue_poll_all"
    t.index ["queue_name", "priority", "job_id"], name: "index_solid_queue_poll_by_queue"
  end

  create_table "solid_queue_recurring_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.datetime "run_at", null: false
    t.string "task_key", null: false
    t.index ["job_id"], name: "index_solid_queue_recurring_executions_on_job_id", unique: true
    t.index ["task_key", "run_at"], name: "index_solid_queue_recurring_executions_on_task_key_and_run_at", unique: true
  end

  create_table "solid_queue_recurring_tasks", force: :cascade do |t|
    t.text "arguments"
    t.string "class_name"
    t.string "command", limit: 2048
    t.datetime "created_at", null: false
    t.text "description"
    t.string "key", null: false
    t.integer "priority", default: 0
    t.string "queue_name"
    t.string "schedule", null: false
    t.boolean "static", default: true, null: false
    t.datetime "updated_at", null: false
    t.index ["key"], name: "index_solid_queue_recurring_tasks_on_key", unique: true
    t.index ["static"], name: "index_solid_queue_recurring_tasks_on_static"
  end

  create_table "solid_queue_scheduled_executions", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.bigint "job_id", null: false
    t.integer "priority", default: 0, null: false
    t.string "queue_name", null: false
    t.datetime "scheduled_at", null: false
    t.index ["job_id"], name: "index_solid_queue_scheduled_executions_on_job_id", unique: true
    t.index ["scheduled_at", "priority", "job_id"], name: "index_solid_queue_dispatch_all"
  end

  create_table "solid_queue_semaphores", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.datetime "expires_at", null: false
    t.string "key", null: false
    t.datetime "updated_at", null: false
    t.integer "value", default: 1, null: false
    t.index ["expires_at"], name: "index_solid_queue_semaphores_on_expires_at"
    t.index ["key", "value"], name: "index_solid_queue_semaphores_on_key_and_value"
    t.index ["key"], name: "index_solid_queue_semaphores_on_key", unique: true
  end

  create_table "users", force: :cascade do |t|
    t.string "address_city", null: false
    t.string "address_complement"
    t.string "address_neighborhood"
    t.string "address_number", null: false
    t.string "address_state", null: false
    t.string "address_street", null: false
    t.string "address_zip_code", null: false
    t.string "business_name"
    t.string "business_sector"
    t.datetime "created_at", null: false
    t.string "document_number", null: false
    t.string "email", default: "", null: false
    t.string "encrypted_password", default: "", null: false
    t.string "full_name", null: false
    t.string "phone_number", null: false
    t.datetime "remember_created_at"
    t.datetime "reset_password_sent_at"
    t.string "reset_password_token"
    t.datetime "updated_at", null: false
    t.string "user_type", default: "individual", null: false
    t.index ["business_sector"], name: "index_users_on_business_sector"
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["reset_password_token"], name: "index_users_on_reset_password_token", unique: true
    t.index ["user_type"], name: "index_users_on_user_type"
  end

  create_table "webhook_deliveries", force: :cascade do |t|
    t.integer "attempts", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "delivered_at"
    t.string "event_type", null: false
    t.string "last_error"
    t.integer "last_response_code"
    t.jsonb "payload", null: false
    t.uuid "public_id", default: -> { "gen_random_uuid()" }, null: false
    t.string "status", default: "pending", null: false
    t.datetime "updated_at", null: false
    t.bigint "webhook_endpoint_id", null: false
    t.index ["public_id"], name: "index_webhook_deliveries_on_public_id", unique: true
    t.index ["webhook_endpoint_id"], name: "index_webhook_deliveries_on_webhook_endpoint_id"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying::text, 'succeeded'::character varying::text, 'failed'::character varying::text])", name: "webhook_deliveries_status_valid"
  end

  create_table "webhook_endpoints", force: :cascade do |t|
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.string "signing_secret", null: false
    t.datetime "updated_at", null: false
    t.string "url", null: false
    t.bigint "user_id", null: false
    t.string "previous_signing_secret"
    t.datetime "previous_secret_expires_at"
    t.index ["user_id"], name: "index_webhook_endpoints_on_user_id", unique: true
  end

  create_table "webhook_events", force: :cascade do |t|
    t.datetime "created_at", null: false
    t.string "event_id"
    t.string "status"
    t.datetime "updated_at", null: false
    t.index ["event_id"], name: "index_webhook_events_on_event_id", unique: true
  end

  add_foreign_key "accounts", "users"
  add_foreign_key "ledger_entries", "accounts"
  add_foreign_key "merchant_api_keys", "users"
  add_foreign_key "payment_requests", "accounts", column: "merchant_account_id"
  add_foreign_key "payment_requests", "accounts", column: "payer_account_id"
  add_foreign_key "payment_requests", "merchant_api_keys"
  add_foreign_key "payouts", "accounts", column: "destination_account_id"
  add_foreign_key "payouts", "accounts", column: "merchant_account_id"
  add_foreign_key "payouts", "merchant_api_keys"
  add_foreign_key "refunds", "payment_requests"
  add_foreign_key "solid_queue_batch_executions", "solid_queue_batches", column: "batch_id", on_delete: :cascade
  add_foreign_key "solid_queue_batch_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_blocked_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_claimed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_failed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_ready_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_recurring_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_scheduled_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "webhook_deliveries", "webhook_endpoints"
  add_foreign_key "webhook_endpoints", "users"
end
