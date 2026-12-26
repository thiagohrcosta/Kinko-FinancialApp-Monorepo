require "rails_helper"
require "json_schemer"

# Keeps docs/openapi.yaml honest: it must be a valid OpenAPI 3.1 document,
# document every gateway route (and nothing that doesn't exist), list every
# error code, and describe what the API really returns.
RSpec.describe "API reference (docs/openapi.yaml)", type: :request do
  let(:document) { YAML.safe_load_file(Rails.root.join("docs/openapi.yaml"), aliases: true) }
  let(:openapi) { JSONSchemer.openapi(document) }

  def schema(name)
    openapi.schema(name)
  end

  def expect_valid(name, data)
    errors = schema(name).validate(data).map { |e| e["error"] }
    expect(errors).to be_empty, "#{name} doesn't match the response:\n#{errors.join("\n")}\n#{JSON.pretty_generate(data)}"
  end

  it "is a valid OpenAPI 3.1 document" do
    errors = openapi.validate.map { |e| e["error"] }
    expect(errors).to be_empty, errors.join("\n")
  end

  it "documents exactly the gateway routes" do
    gateway = %r{\A/api/v1/(merchant|checkout|payment_requests)/}
    routes = Rails.application.routes.routes.filter_map do |route|
      path = route.path.spec.to_s.sub("(.:format)", "").gsub(/:(\w+)/, '{\1}')
      [ route.verb.downcase, path ] if path.match?(gateway) && route.verb.present?
    end.uniq
    documented = document["paths"].flat_map { |path, ops| (ops.keys & %w[get post put patch delete]).map { |verb| [ verb, path ] } }

    expect(documented).to match_array(routes)
  end

  it "lists every error code the API can return" do
    # NotPayable is only a base class: every error raised is one of its subclasses.
    # CreditError covers the customer and admin endpoints, which aren't in this reference.
    # StaffError covers Kinko's own employees, who don't use this reference either.
    internal = [ Credit::CreditError, Staff::StaffError ].flat_map { |base| [ base, *base.descendants ] }
    raised = Payments::PaymentError.descendants - [ Payments::NotPayable ] - internal
    codes = raised.map(&:code) +
            %w[parameter_missing validation_failed resource_missing authentication_required invalid_token
               invalid_api_key access_blocked business_account_required session_required invalid_payment_code]
    enum = document.dig("components", "schemas", "ErrorCode", "enum")

    expect(enum).to match_array(codes.uniq)
  end

  describe "responses match the documented schemas" do
    let(:merchant) { create(:user, :business) }
    let(:payer) { create(:user) }
    let(:key) { MerchantApiKey.issue!(user: merchant, name: "Store") }
    let(:test_key) { MerchantApiKey.issue!(user: merchant, name: "Sandbox", livemode: false) }

    before { WebhookEndpoint.create!(user: merchant, url: "https://merchant.example/hooks") }

    it "for the whole live flow: charge, checkout, pay, refund, webhook event" do
      post "/api/v1/merchant/payment_requests",
           params: { amount_cents: 20_00, description: "Order #1", metadata: { a: 1 }, success_url: "https://shop.example/ok" },
           headers: api_key_headers(key), as: :json
      expect_valid("PaymentRequest", json)
      charge = json

      get "/api/v1/merchant/payment_requests", headers: api_key_headers(key)
      expect_valid("PaymentRequestList", json)

      get "/api/v1/checkout/#{charge['code']}"
      expect_valid("Checkout", json)

      fund(payer, 50_00)
      get "/api/v1/payment_requests/#{charge['code']}", headers: jwt_headers(payer)
      expect_valid("PaymentPreview", json)
      post "/api/v1/payment_requests/#{charge['code']}/pay", headers: jwt_headers(payer)
      expect_valid("PaymentResult", json)

      post "/api/v1/merchant/payment_requests/#{charge['id']}/refunds", params: { amount_cents: 5_00 },
                                                                         headers: api_key_headers(key), as: :json
      expect_valid("Refund", json)

      get "/api/v1/merchant/payment_requests/#{charge['id']}", headers: api_key_headers(key)
      expect_valid("PaymentRequest", json)
      expect(json["payer"]).to be_present

      WebhookDelivery.find_each { |d| expect_valid("Event", d.payload) }
      expect(WebhookDelivery.pluck(:event_type)).to contain_exactly("payment_request.paid", "payment_request.refunded")
    end

    it "for payouts: paid, failed and their webhook events" do
      fund(merchant, 10_00)
      body = { destination_account_uuid: payer.primary_account.uuid, amount_cents: 9_00, description: "Sale #1" }

      post "/api/v1/merchant/payouts", params: body, headers: api_key_headers(key).merge("Idempotency-Key" => "p1"), as: :json
      expect_valid("Payout", json)
      get "/api/v1/merchant/payouts/#{json['id']}", headers: api_key_headers(key)
      expect_valid("Payout", json)

      post "/api/v1/merchant/payouts", params: body, headers: api_key_headers(key).merge("Idempotency-Key" => "p2"), as: :json
      expect_valid("Error", json)
      expect_valid("Payout", Payout.find_by!(idempotency_key: "p2").as_merchant_json.deep_stringify_keys)

      WebhookDelivery.find_each { |d| expect_valid("Event", d.payload) }
      expect(WebhookDelivery.pluck(:event_type)).to contain_exactly("payout.paid", "payout.failed")
    end

    it "for test mode, credentials, webhooks and errors" do
      post "/api/v1/merchant/payment_requests", params: { amount_cents: 1_00, description: "Test" },
                                                headers: api_key_headers(test_key), as: :json
      post "/api/v1/merchant/payment_requests/#{json['id']}/simulate_payment", headers: api_key_headers(test_key)
      expect_valid("PaymentRequest", json)

      post "/api/v1/merchant/api_keys", params: { name: "CI" }, headers: jwt_headers(merchant), as: :json
      expect_valid("ApiKey", json)

      get "/api/v1/merchant/webhook_endpoint", headers: jwt_headers(merchant)
      expect_valid("WebhookEndpoint", json["endpoint"])
      json["deliveries"].each { |d| expect_valid("WebhookDelivery", d) }

      post "/api/v1/merchant/payment_requests", params: {}, headers: api_key_headers(key), as: :json
      expect_valid("Error", json)
      get "/api/v1/merchant/payment_requests", headers: { "Authorization" => "Bearer kinko_sk_live_nope" }
      expect_valid("Error", json)
      post "/api/v1/merchant/payment_requests", params: { amount_cents: 1, description: "x", success_url: "ftp://x" },
                                                headers: api_key_headers(key), as: :json
      expect_valid("Error", json)
    end
  end

  describe "serving it" do
    it "serves the interactive reference at /api-docs" do
      get "/api-docs"

      expect(response).to have_http_status(:ok)
      expect(response.media_type).to eq("text/html")
      expect(response.body).to include('"url":"/api-docs/openapi.yaml"', '"preferredSecurityScheme":"ApiKey"')
      # Kinko brand: logo, links to the web app's developer portal and dashboard.
      expect(response.body).to include('src="/api-docs/kinko-logo.png"', "http://localhost:3001/developers",
                                       "/dashboard/merchant/developers")
    end

    it "serves the document as YAML and JSON (importable into Postman)" do
      get "/api-docs/openapi.yaml"
      expect(response).to have_http_status(:ok)
      expect(YAML.safe_load(response.body, aliases: true)["openapi"]).to eq("3.1.0")

      get "/api-docs/openapi.json"
      expect(response).to have_http_status(:ok)
      expect(json["info"]["title"]).to eq("Kinko Payments API")
      expect(json.dig("webhooks", "payment_request.canceled", "post", "requestBody")).to be_present
    end
  end
end
