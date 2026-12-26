require "rails_helper"

RSpec.describe "Api::V1::Merchant::Payouts", type: :request do
  let(:merchant) { create(:user, :business) }
  let(:seller) { create(:user) }
  let(:key) { MerchantApiKey.issue!(user: merchant, name: "Marketplace") }
  let(:params) do
    { destination_account_uuid: seller.primary_account.uuid, amount_cents: 90_00, description: "Sale #1001",
      external_reference: "1001", metadata: { seller_id: 7 } }
  end

  before { WebhookEndpoint.create!(user: merchant, url: "https://merchant.example/hooks") }

  def payout(overrides = {}, idempotency_key: "payout-1", headers: api_key_headers(key))
    headers = headers.merge("Idempotency-Key" => idempotency_key) if idempotency_key
    post "/api/v1/merchant/payouts", params: params.merge(overrides), headers: headers, as: :json
  end

  it "pays the destination account and keeps the rest with the merchant" do
    fund(merchant, 100_00)

    payout

    expect(response).to have_http_status(:created)
    expect(json).to include("object" => "payout", "status" => "paid", "livemode" => true, "amount_cents" => 90_00,
                            "currency" => "USD", "destination_account_uuid" => seller.primary_account.uuid,
                            "external_reference" => "1001", "metadata" => { "seller_id" => "7" }, "failure_code" => nil)
    expect(balance_of(merchant)).to eq(10_00)
    expect(balance_of(seller)).to eq(90_00)
  end

  it "writes balanced ledger legs under the payout id" do
    fund(merchant, 100_00)
    payout

    legs = LedgerEntry.where(transaction_id: json["id"])
    expect(legs.map { |l| [ l.account_id, l.entry_type, l.amount_cents, l.description ] }).to contain_exactly(
      [ merchant.primary_account.id, "debit", 90_00, "Payout to #{seller.display_name}: Sale #1001" ],
      [ seller.primary_account.id, "credit", 90_00, "Payout from #{merchant.display_name}: Sale #1001" ]
    )
  end

  it "does not reveal who owns the destination account" do
    fund(merchant, 100_00)
    payout

    expect(response.body).not_to include(seller.full_name)
  end

  describe "idempotency" do
    before { fund(merchant, 200_00) }

    it "requires an Idempotency-Key" do
      payout(idempotency_key: nil)

      expect(response).to have_http_status(:bad_request)
      expect(json["error"]).to include("code" => "parameter_missing", "param" => "Idempotency-Key")
      expect(Payout.count).to eq(0)
    end

    it "returns the original payout on a retry, without paying or notifying twice" do
      payout
      first = json
      payout

      expect(response).to have_http_status(:ok)
      expect(json).to eq(first)
      expect(balance_of(seller)).to eq(90_00)
      expect(WebhookDelivery.where(event_type: "payout.paid").count).to eq(1)
    end

    it "rejects the same key with any different parameter" do
      payout
      other = create(:user, email: "other@example.com")

      [ { amount_cents: 1 }, { description: "Other" }, { external_reference: "2" }, { metadata: { a: 1 } },
        { destination_account_uuid: other.primary_account.uuid } ].each do |change|
        payout(change)
        expect(response).to have_http_status(:conflict), "accepted #{change}"
        expect(error_code).to eq("idempotency_conflict")
      end
      expect(balance_of(seller)).to eq(90_00)
    end

    it "keeps the keys of different merchants apart" do
      other = create(:user, :business, email: "other@example.com")
      fund(other, 100_00)
      payout
      payout(headers: api_key_headers(MerchantApiKey.issue!(user: other, name: "Other")))

      expect(response).to have_http_status(:created)
      expect(balance_of(seller)).to eq(180_00)
    end
  end

  describe "without enough balance" do
    before { fund(merchant, 89_99) }

    it "moves nothing, records the failure and notifies once" do
      2.times do
        payout
        expect(response).to have_http_status(:unprocessable_content)
        expect(json["error"]).to include("type" => "payment_error", "code" => "insufficient_funds")
      end

      expect(Payout.sole).to have_attributes(status: "failed", failure_code: "insufficient_funds", paid_at: nil)
      expect(balance_of(merchant)).to eq(89_99)
      expect(balance_of(seller)).to eq(0)
      delivery = WebhookDelivery.where(event_type: "payout.failed").sole
      expect(delivery.payload["data"]).to include("id" => Payout.sole.public_id, "status" => "failed",
                                                  "external_reference" => "1001")
    end

    it "pays the same payout when retried with the same key after adding funds" do
      payout
      fund(merchant, 1)
      payout

      expect(response).to have_http_status(:created)
      expect(json).to include("id" => Payout.sole.public_id, "status" => "paid", "failure_code" => nil)
      expect(balance_of(merchant)).to eq(0)
      expect(balance_of(seller)).to eq(90_00)
      expect(WebhookDelivery.pluck(:event_type)).to contain_exactly("payout.failed", "payout.paid")
    end
  end

  it "refuses an unknown destination and the merchant's own account" do
    fund(merchant, 100_00)

    payout({ destination_account_uuid: SecureRandom.uuid })
    expect(response).to have_http_status(:not_found)
    expect(json["error"]).to include("code" => "account_not_found", "param" => "destination_account_uuid")

    payout({ destination_account_uuid: merchant.primary_account.uuid })
    expect(response).to have_http_status(:unprocessable_content)
    expect(error_code).to eq("same_account")
    expect(Payout.count).to eq(0)
  end

  it "refuses invalid parameters" do
    fund(merchant, 100_00)

    [ 0, -5, "abc", 1.5 ].each do |bad|
      payout({ amount_cents: bad })
      expect(json["error"]).to include("code" => "parameter_invalid", "param" => "amount_cents"), "accepted #{bad.inspect}"
    end
    [ { amount_cents: 2**63 }, { description: "x" * 141 }, { external_reference: "x" * 101 } ].each do |bad|
      payout(bad)
      expect(error_code).to eq("validation_failed"), "accepted #{bad}"
    end
    payout(idempotency_key: "k" * 256)
    expect(error_code).to eq("validation_failed")
    payout({ description: nil })
    expect(json["error"]).to include("code" => "parameter_missing", "param" => "description")
    expect(Payout.count).to eq(0)
  end

  it "refuses requests without a key, with a revoked key and from an individual account" do
    payout(headers: {})
    expect(response).to have_http_status(:unauthorized)

    key.revoke!
    payout
    expect(error_code).to eq("invalid_api_key")

    payout(headers: jwt_headers(seller))
    expect(error_code).to eq("business_account_required")
    expect(Payout.count).to eq(0)
  end

  it "creates test payouts without touching the ledger, isolated from live ones" do
    test_headers = api_key_headers(MerchantApiKey.issue!(user: merchant, name: "Sandbox", livemode: false))

    expect { payout(headers: test_headers) }.not_to change(LedgerEntry, :count)

    expect(response).to have_http_status(:created)
    expect(json).to include("livemode" => false, "status" => "paid")
    expect(WebhookDelivery.sole.payload).to include("type" => "payout.paid", "livemode" => false)

    id = json["id"]
    get "/api/v1/merchant/payouts/#{id}", headers: test_headers
    expect(response).to have_http_status(:ok)
    get "/api/v1/merchant/payouts/#{id}", headers: api_key_headers(key)
    expect(error_code).to eq("resource_missing")

    # The same key in live mode is a different payout.
    fund(merchant, 90_00)
    payout
    expect(response).to have_http_status(:created)
    expect(json["id"]).not_to eq(id)
    expect(balance_of(seller)).to eq(90_00)
  end

  it "shows a payout only to the merchant that made it" do
    fund(merchant, 100_00)
    payout
    created = json

    get "/api/v1/merchant/payouts/#{created['id']}", headers: api_key_headers(key)
    expect(json).to eq(created)

    other = create(:user, :business, email: "other@example.com")
    get "/api/v1/merchant/payouts/#{created['id']}", headers: api_key_headers(MerchantApiKey.issue!(user: other, name: "Other"))
    expect(response).to have_http_status(:not_found)
  end

  it "rolls back the payout and its webhook when the ledger write fails" do
    fund(merchant, 100_00)
    allow(AccountRepository).to receive(:save).and_raise(ActiveRecord::StatementInvalid)

    expect { payout }.to raise_error(ActiveRecord::StatementInvalid)

    expect(Payout.count).to eq(0)
    expect(WebhookDelivery.count).to eq(0)
  end

  it "refuses while the merchant's account is blocked" do
    fund(merchant, 100_00)
    merchant.primary_account.block!("debt")
    payout
    expect(error_code).to eq("account_blocked")
  end
end
