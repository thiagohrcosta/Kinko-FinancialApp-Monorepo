require "rails_helper"

RSpec.describe "Api::V1::Merchant::WebhookDeliveries", type: :request do
  let(:merchant) { create(:user, :business) }
  let!(:endpoint) { WebhookEndpoint.create!(user: merchant, url: "https://merchant.example/hooks") }
  let!(:delivery) do
    WebhookDelivery.enqueue_for(user: merchant, event_type: "payment_request.paid", data: { id: "pr_1" })
                   .tap { |d| d.update!(status: "failed", attempts: 8) }
  end

  it "resends an event as a new delivery with the same event id" do
    expect do
      post "/api/v1/merchant/webhook_deliveries/#{delivery.public_id}/redeliver", headers: jwt_headers(merchant)
    end.to have_enqueued_job(WebhookDeliveryJob)

    expect(response).to have_http_status(:accepted)
    copy = WebhookDelivery.find_by!(public_id: json["id"])
    expect(copy).to have_attributes(status: "pending", attempts: 0, event_type: "payment_request.paid")
    expect(copy.payload).to eq(delivery.reload.payload)
    expect(json["event_id"]).to eq("evt_#{delivery.public_id}")
  end

  it "requires a dashboard session" do
    key = MerchantApiKey.issue!(user: merchant, name: "Store")

    post "/api/v1/merchant/webhook_deliveries/#{delivery.public_id}/redeliver", headers: api_key_headers(key)

    expect(response).to have_http_status(:forbidden)
    expect(error_code).to eq("session_required")
  end

  it "does not find another merchant's delivery" do
    other = create(:user, :business, email: "other@example.com")

    post "/api/v1/merchant/webhook_deliveries/#{delivery.public_id}/redeliver", headers: jwt_headers(other)

    expect(response).to have_http_status(:not_found)
  end

  it "refuses while the endpoint is disabled" do
    endpoint.update!(active: false)

    post "/api/v1/merchant/webhook_deliveries/#{delivery.public_id}/redeliver", headers: jwt_headers(merchant)

    expect(response).to have_http_status(:unprocessable_content)
  end
end
