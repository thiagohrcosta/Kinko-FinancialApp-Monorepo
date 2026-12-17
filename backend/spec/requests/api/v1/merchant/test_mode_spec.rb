require "rails_helper"

RSpec.describe "Merchant API test mode", type: :request do
  let(:merchant) { create(:user, :business) }
  let(:payer) { create(:user) }
  let(:live_key) { MerchantApiKey.issue!(user: merchant, name: "Live") }
  let(:test_key) { MerchantApiKey.issue!(user: merchant, name: "Sandbox", livemode: false) }
  let(:params) { { amount_cents: 50_00, description: "Order #7" } }

  before { WebhookEndpoint.create!(user: merchant, url: "https://merchant.example/hooks") }

  def create_charge(key, extra = {}, headers: {})
    post "/api/v1/merchant/payment_requests", params: params.merge(extra), headers: api_key_headers(key).merge(headers), as: :json
    json
  end

  it "creates test charges with a test key and live charges with a live key" do
    expect(create_charge(test_key)).to include("livemode" => false)
    expect(create_charge(live_key)).to include("livemode" => true)
  end

  it "keeps live and test data apart" do
    test_charge = create_charge(test_key)
    live_charge = create_charge(live_key)

    get "/api/v1/merchant/payment_requests", headers: api_key_headers(test_key)
    expect(json["data"].pluck("id")).to eq([ test_charge["id"] ])

    get "/api/v1/merchant/payment_requests/#{live_charge['id']}", headers: api_key_headers(test_key)
    expect(response).to have_http_status(:not_found)
    expect(error_code).to eq("resource_missing")

    get "/api/v1/merchant/payment_requests/#{test_charge['id']}", headers: api_key_headers(live_key)
    expect(response).to have_http_status(:not_found)
  end

  it "lets the dashboard switch to test data with ?mode=test" do
    test_charge = create_charge(test_key)
    create_charge(live_key)

    get "/api/v1/merchant/payment_requests?mode=test", headers: jwt_headers(merchant)
    expect(json["data"].pluck("id")).to eq([ test_charge["id"] ])

    post "/api/v1/merchant/payment_requests?mode=test", params: params, headers: jwt_headers(merchant), as: :json
    expect(json["livemode"]).to be(false)
  end

  it "does not let a test charge and a live charge collide on the same Idempotency-Key" do
    a = create_charge(test_key, headers: { "Idempotency-Key" => "order-7" })
    b = create_charge(live_key, headers: { "Idempotency-Key" => "order-7" })

    expect(response).to have_http_status(:created)
    expect(a["id"]).not_to eq(b["id"])
  end

  describe "POST /merchant/payment_requests/:id/simulate_payment" do
    it "marks a test charge paid without touching the ledger and sends a test webhook" do
      charge = create_charge(test_key)

      expect do
        post "/api/v1/merchant/payment_requests/#{charge['id']}/simulate_payment", headers: api_key_headers(test_key)
      end.not_to change(LedgerEntry, :count)

      expect(response).to have_http_status(:ok)
      expect(json).to include("status" => "paid", "livemode" => false, "payer" => nil)
      expect(json["paid_at"]).to be_present

      delivery = WebhookDelivery.order(:id).last
      expect(delivery.payload).to include("type" => "payment_request.paid", "livemode" => false)
    end

    it "is idempotent" do
      charge = create_charge(test_key)
      2.times { post "/api/v1/merchant/payment_requests/#{charge['id']}/simulate_payment", headers: api_key_headers(test_key) }

      expect(response).to have_http_status(:ok)
      expect(WebhookDelivery.where(event_type: "payment_request.paid").count).to eq(1)
    end

    it "refuses live charges" do
      charge = create_charge(live_key)

      post "/api/v1/merchant/payment_requests/#{charge['id']}/simulate_payment", headers: api_key_headers(live_key)

      expect(response).to have_http_status(:unprocessable_content)
      expect(error_code).to eq("live_mode_charge")
      expect(PaymentRequest.find_by(public_id: charge["id"])).to be_pending
    end

    it "refuses canceled and expired test charges" do
      charge = create_charge(test_key)
      post "/api/v1/merchant/payment_requests/#{charge['id']}/cancel", headers: api_key_headers(test_key)
      post "/api/v1/merchant/payment_requests/#{charge['id']}/simulate_payment", headers: api_key_headers(test_key)
      expect(error_code).to eq("canceled")

      lapsed = create_charge(test_key)
      PaymentRequest.find_by(public_id: lapsed["id"]).update_columns(expires_at: 1.minute.ago)
      post "/api/v1/merchant/payment_requests/#{lapsed['id']}/simulate_payment", headers: api_key_headers(test_key)
      expect(error_code).to eq("expired")
      expect(PaymentRequest.find_by(public_id: lapsed["id"])).to be_expired
    end
  end

  it "never lets a Kinko user pay a test charge with real balance" do
    charge = create_charge(test_key)
    fund(payer, 100_00)

    post "/api/v1/payment_requests/#{charge['code']}/pay", headers: jwt_headers(payer)

    expect(response).to have_http_status(:unprocessable_content)
    expect(error_code).to eq("test_mode_charge")
    expect(balance_of(payer)).to eq(100_00)
  end
end
