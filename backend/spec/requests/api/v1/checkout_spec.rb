require "rails_helper"

RSpec.describe "Hosted checkout", type: :request do
  let(:merchant) { create(:user, :business) }
  let(:payer) { create(:user) }
  let(:key) { MerchantApiKey.issue!(user: merchant, name: "Store") }
  let(:test_key) { MerchantApiKey.issue!(user: merchant, name: "Sandbox", livemode: false) }
  let(:redirects) do
    { success_url: "https://shop.example/orders/42/thanks?src=kinko", cancel_url: "https://shop.example/cart" }
  end

  def create_charge(api_key = key, extra = {})
    post "/api/v1/merchant/payment_requests",
         params: { amount_cents: 42_00, description: "Order #42" }.merge(redirects).merge(extra),
         headers: api_key_headers(api_key), as: :json
    json
  end

  describe "creating a charge with redirect URLs" do
    it "returns the checkout_url and stores the redirect URLs" do
      charge = create_charge

      expect(response).to have_http_status(:created)
      expect(charge).to include("success_url" => redirects[:success_url], "cancel_url" => redirects[:cancel_url],
                                "checkout_url" => "http://localhost:3001/pay/#{charge['code']}")
    end

    it "rejects URLs that are not absolute http(s) URLs" do
      [ "javascript:alert(1)", "ftp://shop.example", "/relative/path", "https://user:pass@shop.example/x",
        "https://#{'a' * 2000}.example" ].each do |bad|
        create_charge(key, success_url: bad)

        expect(response).to have_http_status(:unprocessable_content), "accepted #{bad}"
        expect(json["error"]).to include("code" => "validation_failed", "param" => "success_url")
      end
    end

    it "requires https outside development and test" do
      allow(Rails.env).to receive(:local?).and_return(false)

      create_charge(key, success_url: "http://shop.example/thanks")

      expect(response).to have_http_status(:unprocessable_content)
      expect(json.dig("error", "message")).to eq("Success url must be an absolute https URL")
    end
  end

  describe "GET /api/v1/checkout/:code (public)" do
    it "shows what the customer is paying, and where they go back, without authentication" do
      charge = create_charge

      get "/api/v1/checkout/#{charge['code']}"

      expect(response).to have_http_status(:ok)
      expect(json).to include("object" => "checkout", "status" => "pending", "livemode" => true, "amount_cents" => 42_00,
                              "description" => "Order #42",
                              "merchant" => { "name" => merchant.display_name, "sector" => merchant.business_sector })
      expect(json["success_redirect_url"])
        .to eq("https://shop.example/orders/42/thanks?src=kinko&payment_request=#{charge['id']}")
      expect(json["cancel_redirect_url"]).to eq("https://shop.example/cart?payment_request=#{charge['id']}")
    end

    it "does not reveal account numbers, metadata or the payer" do
      charge = create_charge(key, metadata: { customer_email: "buyer@example.com" })

      get "/api/v1/checkout/#{charge['code']}"

      expect(response.body).not_to include(merchant.primary_account.uuid)
      expect(response.body).not_to include("buyer@example.com")
      expect(json).not_to have_key("payer")
    end

    it "accepts formatted codes and rejects invalid ones" do
      charge = create_charge

      get "/api/v1/checkout/#{charge['code'].scan(/.{1,4}/).join('-').downcase}"
      expect(response).to have_http_status(:ok)

      get "/api/v1/checkout/KNK1NOPE"
      expect(response).to have_http_status(:unprocessable_content)
      expect(error_code).to eq("invalid_payment_code")

      get "/api/v1/checkout/#{Payments::PaymentCode.generate}"
      expect(response).to have_http_status(:not_found)
    end
  end

  describe "paying on the checkout page" do
    it "returns the success redirect URL with the payment" do
      charge = create_charge
      fund(payer, 100_00)

      post "/api/v1/payment_requests/#{charge['code']}/pay", headers: jwt_headers(payer)

      expect(response).to have_http_status(:ok)
      expect(json["success_redirect_url"]).to end_with("payment_request=#{charge['id']}")
      expect(balance_of(merchant)).to eq(42_00)
    end
  end

  describe "POST /api/v1/checkout/:code/simulate" do
    it "pays a test charge without a Kinko account" do
      charge = create_charge(test_key)

      post "/api/v1/checkout/#{charge['code']}/simulate"

      expect(response).to have_http_status(:ok)
      expect(json).to include("status" => "paid", "livemode" => false)
      expect(json["success_redirect_url"]).to end_with("payment_request=#{charge['id']}")
      expect(LedgerEntry.count).to eq(0)
    end

    it "refuses to simulate a live charge" do
      charge = create_charge

      post "/api/v1/checkout/#{charge['code']}/simulate"

      expect(response).to have_http_status(:unprocessable_content)
      expect(error_code).to eq("live_mode_charge")
      expect(PaymentRequest.find_by(public_id: charge["id"])).to be_pending
    end
  end
end
