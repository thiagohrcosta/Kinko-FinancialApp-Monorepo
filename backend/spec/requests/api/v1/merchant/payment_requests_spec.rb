require "rails_helper"

RSpec.describe "Api::V1::Merchant::PaymentRequests", type: :request do
  let(:merchant) { create(:user, :business) }
  let(:key) { MerchantApiKey.issue!(user: merchant, name: "Integration") }
  let(:headers) { api_key_headers(key) }
  let(:params) { { amount_cents: 129_90, description: "Order #1001", external_reference: "ord_1001" } }

  describe "POST /api/v1/merchant/payment_requests" do
    it "creates a charge with a payment code" do
      post "/api/v1/merchant/payment_requests", params: params, headers: headers, as: :json

      expect(response).to have_http_status(:created)
      expect(json).to include("object" => "payment_request", "status" => "pending", "amount_cents" => 129_90,
                              "fee_cents" => 0, "external_reference" => "ord_1001")
      expect(Payments::PaymentCode.valid?(json["code"])).to be(true)
      expect(PaymentRequest.find_by(public_id: json["id"]).merchant_api_key).to eq(key)
    end

    it "accepts string metadata and caps it at 20 keys" do
      post "/api/v1/merchant/payment_requests", params: params.merge(metadata: { order: 1, sku: "A" }), headers: headers, as: :json
      expect(json["metadata"]).to eq("order" => "1", "sku" => "A")

      too_many = (1..21).to_h { |i| [ "k#{i}", "v" ] }
      post "/api/v1/merchant/payment_requests", params: params.merge(metadata: too_many), headers: headers, as: :json
      expect(response).to have_http_status(:unprocessable_entity)

      post "/api/v1/merchant/payment_requests", params: params.merge(metadata: "nope"), headers: headers, as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it "replays the original charge for the same Idempotency-Key" do
      post "/api/v1/merchant/payment_requests", params: params, headers: headers.merge("Idempotency-Key" => "abc"), as: :json
      first = json

      post "/api/v1/merchant/payment_requests", params: params, headers: headers.merge("Idempotency-Key" => "abc"), as: :json

      expect(response).to have_http_status(:ok)
      expect(json["id"]).to eq(first["id"])
      expect(PaymentRequest.count).to eq(1)
    end

    it "returns 409 when an Idempotency-Key is reused with different parameters" do
      post "/api/v1/merchant/payment_requests", params: params, headers: headers.merge("Idempotency-Key" => "abc"), as: :json
      post "/api/v1/merchant/payment_requests", params: params.merge(amount_cents: 1), headers: headers.merge("Idempotency-Key" => "abc"), as: :json

      expect(response).to have_http_status(:conflict)
    end

    it "validates input" do
      post "/api/v1/merchant/payment_requests", params: params.except(:amount_cents), headers: headers, as: :json
      expect(response).to have_http_status(:bad_request)
      expect(json["error"]).to eq("type" => "invalid_request_error", "code" => "parameter_missing",
                                  "message" => "Missing parameter: amount_cents", "param" => "amount_cents")

      post "/api/v1/merchant/payment_requests", params: params.merge(amount_cents: 10.5), headers: headers, as: :json
      expect(response).to have_http_status(:unprocessable_entity)

      post "/api/v1/merchant/payment_requests", params: params.merge(expires_in: "soon"), headers: headers, as: :json
      expect(response).to have_http_status(:unprocessable_entity)
      expect(json["error"]).to include("code" => "parameter_invalid", "param" => "expires_in")
      expect(error_message).to match(/expires_in/)
    end
  end

  describe "Idempotency-Key fingerprint" do
    let(:idem) { headers.merge("Idempotency-Key" => "order-1001") }
    let(:full) { params.merge(metadata: { a: "1", b: "2" }, expires_in: 3600, success_url: "https://shop.example/ok") }

    it "replays when every parameter matches, whatever the metadata key order" do
      post "/api/v1/merchant/payment_requests", params: full, headers: idem, as: :json
      first = json["id"]
      post "/api/v1/merchant/payment_requests", params: full.merge(metadata: { b: "2", a: "1" }, expires_in: "3600"),
                                                headers: idem, as: :json

      expect(response).to have_http_status(:ok)
      expect(json["id"]).to eq(first)
    end

    {
      metadata: { a: "1", b: "changed" },
      expires_in: 7200,
      success_url: "https://shop.example/other",
      cancel_url: "https://shop.example/cart",
      description: "Another order",
      external_reference: "ord_9"
    }.each do |field, value|
      it "returns 409 when #{field} differs on replay" do
        post "/api/v1/merchant/payment_requests", params: full, headers: idem, as: :json
        post "/api/v1/merchant/payment_requests", params: full.merge(field => value), headers: idem, as: :json

        expect(response).to have_http_status(:conflict)
        expect(json["error"]).to include("type" => "idempotency_error", "code" => "idempotency_conflict")
        expect(PaymentRequest.count).to eq(1)
      end
    end

    it "still replays charges created before fingerprints existed" do
      post "/api/v1/merchant/payment_requests", params: params, headers: idem, as: :json
      PaymentRequest.last.update_columns(request_fingerprint: nil)

      post "/api/v1/merchant/payment_requests", params: params, headers: idem, as: :json
      expect(response).to have_http_status(:ok)
    end
  end

  describe "GET /api/v1/merchant/payment_requests?updated_since=" do
    it "lists only charges changed since the given time, for reconciliation without webhooks" do
      old = create(:payment_request, merchant: merchant)
      old.update_columns(updated_at: 2.days.ago)
      recent = create(:payment_request, merchant: merchant)

      get "/api/v1/merchant/payment_requests", params: { updated_since: 1.day.ago.iso8601 }, headers: headers

      expect(json["data"].pluck("id")).to eq([ recent.public_id ])
    end

    it "rejects an invalid time or status" do
      get "/api/v1/merchant/payment_requests", params: { updated_since: "yesterday" }, headers: headers
      expect(json["error"]).to include("code" => "parameter_invalid", "param" => "updated_since")

      get "/api/v1/merchant/payment_requests", params: { status: "bogus" }, headers: headers
      expect(json["error"]).to include("code" => "parameter_invalid", "param" => "status")
    end
  end

  describe "GET /api/v1/merchant/payment_requests" do
    let(:other_merchant) { create(:user, :business, email: "other@example.com") }

    before do
      create(:payment_request, merchant: merchant, description: "pending one")
      lapsed = create(:payment_request, merchant: merchant, description: "lapsed one")
      lapsed.update_columns(expires_at: 1.minute.ago)
      create(:payment_request, merchant: merchant, description: "canceled one", status: "canceled", canceled_at: Time.current)
      create(:payment_request, merchant: other_merchant, description: "not mine")
    end

    it "lists only the merchant's own charges" do
      get "/api/v1/merchant/payment_requests", headers: headers

      expect(json["data"].map { |r| r["description"] }).to contain_exactly("pending one", "lapsed one", "canceled one")
    end

    it "filters by effective status" do
      get "/api/v1/merchant/payment_requests", params: { status: "pending" }, headers: headers
      expect(json["data"].map { |r| r["description"] }).to eq([ "pending one" ])

      get "/api/v1/merchant/payment_requests", params: { status: "expired" }, headers: headers
      expect(json["data"].map { |r| [ r["description"], r["status"] ] }).to eq([ [ "lapsed one", "expired" ] ])
    end

    it "paginates with a clamped limit" do
      get "/api/v1/merchant/payment_requests", params: { limit: 1, offset: 1 }, headers: headers
      expect(json).to include("limit" => 1, "offset" => 1)
      expect(json["data"].size).to eq(1)

      get "/api/v1/merchant/payment_requests", params: { limit: 10_000, offset: -5 }, headers: headers
      expect(json).to include("limit" => 100, "offset" => 0)
    end
  end

  describe "GET /api/v1/merchant/payment_requests/:id" do
    it "shows a charge by public id and hides other merchants' charges" do
      mine = create(:payment_request, merchant: merchant).reload
      theirs = create(:payment_request, merchant: create(:user, :business, email: "other@example.com")).reload

      get "/api/v1/merchant/payment_requests/#{mine.public_id}", headers: headers
      expect(response).to have_http_status(:ok)
      expect(json["id"]).to eq(mine.public_id)

      get "/api/v1/merchant/payment_requests/#{theirs.public_id}", headers: headers
      expect(response).to have_http_status(:not_found)

      get "/api/v1/merchant/payment_requests/#{mine.id}", headers: headers
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "POST /api/v1/merchant/payment_requests/:id/cancel" do
    it "cancels a pending charge" do
      charge = create(:payment_request, merchant: merchant).reload

      post "/api/v1/merchant/payment_requests/#{charge.public_id}/cancel", headers: headers

      expect(response).to have_http_status(:ok)
      expect(json["status"]).to eq("canceled")
    end

    it "refuses to cancel twice" do
      charge = create(:payment_request, merchant: merchant, status: "canceled", canceled_at: Time.current).reload

      post "/api/v1/merchant/payment_requests/#{charge.public_id}/cancel", headers: headers

      expect(response).to have_http_status(:unprocessable_entity)
    end
  end

  it "filters by a final status, and reads interest_free_installments as text" do
    paid = create(:payment_request, merchant: merchant, status: "paid", paid_at: Time.current, payment_method: "balance", payer_account: create(:user).primary_account)
    get "/api/v1/merchant/payment_requests", params: { status: "paid" }, headers: headers
    expect(json["data"].map { |c| c["id"] }).to eq([ paid.public_id ])
    { "true" => true, "false" => false }.each do |text, value|
      charge = Payments::CreatePaymentRequest.new.call(merchant: merchant, amount_cents: 10_00, description: "x", interest_free_installments: text).payment_request
      expect(charge.interest_free_installments).to be(value)
    end
    expect { Payments::CreatePaymentRequest.new.call(merchant: merchant, amount_cents: 10_00, description: "x", interest_free_installments: "maybe") }
      .to raise_error(Payments::InvalidParams)
  end
end
