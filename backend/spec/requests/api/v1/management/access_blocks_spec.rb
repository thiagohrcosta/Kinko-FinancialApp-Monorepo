require "rails_helper"

RSpec.describe "Blocking a login", type: :request do
  let(:general) { create(:user, :general_manager) }
  let(:manager) { create(:user, :account_manager) }
  let(:client) { create(:user, account_manager: manager) }

  def login(user) = post("/api/v1/auth/login", params: { email: user.email, password: "SecurePassword123!" }, as: :json)
  def block(user, by: general, reason: "Suspected account takeover") = as(by, :post, "management/access_blocks", user_id: user.id, reason: reason)
  def unblock(user) = as(general, :delete, "management/access_blocks/#{user.id}", reason: "Identity confirmed")

  it "stops new logins, open sessions and API keys, and says nothing about why" do
    store = create(:user, :business)
    key = MerchantApiKey.issue!(user: store, name: "Store")
    login(store)
    token = json["token"]

    expect(block(store)).to have_http_status(:created)

    login(store)
    expect(response).to have_http_status(:forbidden)
    expect(error_code).to eq("access_blocked")
    expect(response.body).not_to include("takeover")
    get "/api/v1/accounts/balance", headers: { "Authorization" => "Bearer #{token}" }
    expect([ response.status, error_code ]).to eq([ 403, "access_blocked" ])
    get "/api/v1/merchant/payment_requests", headers: api_key_headers(key)
    expect([ response.status, error_code ]).to eq([ 403, "access_blocked" ])
    expect(store.reload.active_for_authentication?).to be(false)
  end

  it "doesn't tell someone with the wrong password that the login is blocked" do
    block(client)
    post "/api/v1/auth/login", params: { email: client.email, password: "wrong" }, as: :json
    expect(response).to have_http_status(:unauthorized)
  end

  it "leaves the bank account alone: money still arrives and the balance stays" do
    fund(client, 100_00)
    block(client)
    payer = create(:user)
    fund(payer, 50_00)
    as(payer, :post, "transfers", destination_account_uuid: client.primary_account.uuid, amount_cents: 50_00)
    expect(response).to have_http_status(:ok)
    expect(balance_of(client)).to eq(150_00)
    expect(client.primary_account.reload.status).to eq("active")
  end

  it "keeps old sessions dead after an unblock" do
    login(client)
    old = { "Authorization" => "Bearer #{json['token']}" }
    block(client)
    expect(unblock(client)).to have_http_status(:ok)

    get "/api/v1/accounts/balance", headers: old
    expect(response).to have_http_status(:unauthorized)
    login(client)
    get "/api/v1/accounts/balance", headers: { "Authorization" => "Bearer #{json['token']}" }
    expect(response).to have_http_status(:ok)
    expect(AdminAuditEvent.where(subject_id: client.id).pluck(:action)).to eq(%w[access.blocked access.unblocked])
  end

  it "also blocks an account manager, but never oneself, another general manager, an admin or the system user" do
    expect(block(manager)).to have_http_status(:created)
    system = create(:user).tap { |u| create(:account_record, user: u, kind: "system") }
    [ general, create(:user, :general_manager), create(:user, role: "admin"), system ].each do |protected_user|
      block(protected_user)
      expect(error_code).to eq("protected_user")
      expect(protected_user.reload).not_to be_access_blocked
    end
  end

  it "needs a reason, and refuses to block or unblock twice" do
    block(client, reason: " ")
    expect(json.dig("error", "param")).to eq("reason")
    unblock(client)
    expect(error_code).to eq("access_not_blocked")
    block(client)
    block(client)
    expect(error_code).to eq("access_already_blocked")
  end

  describe "an account manager's request" do
    def ask(reason: "Client reported a stolen phone") = as(manager, :post, "portfolio/clients/#{client.id}/access_block_requests", reason: reason)

    it "blocks nothing until a general manager approves it" do
      expect(ask).to have_http_status(:created)
      expect(client.reload).not_to be_access_blocked
      as(general, :get, "management/approvals")
      request = json["block_requests"].sole
      expect(request).to include("reason" => "Client reported a stolen phone", "requested_by" => manager.full_name)

      as(manager, :post, "management/access_block_requests/#{request['id']}/approval")
      expect(response).to have_http_status(:not_found)
      as(general, :post, "management/access_block_requests/#{request['id']}/approval")
      expect(json["status"]).to eq("approved")
      expect(client.reload).to have_attributes(access_blocked?: true, access_blocked_reason: "Client reported a stolen phone")
      as(general, :post, "management/access_block_requests/#{request['id']}/rejection", reason: "late")
      expect(error_code).to eq("request_already_decided")
    end

    it "can be rejected with a reason the manager sees" do
      ask
      as(general, :post, "management/access_block_requests/#{json['id']}/rejection", reason: "Call the client first")
      expect(client.reload).not_to be_access_blocked
      as(manager, :get, "portfolio/clients/#{client.id}")
      expect(json.dig("access", "requests").sole).to include("status" => "rejected", "decision_reason" => "Call the client first")
    end

    it "is one at a time, and closes when the general manager blocks directly" do
      ask
      ask
      expect(error_code).to eq("block_request_exists")
      block(client)
      expect(AccessBlockRequest.sole.status).to eq("approved")
      ask
      expect(error_code).to eq("access_already_blocked")
    end
  end

  it "lists the blocked logins" do
    block(client)
    as(general, :get, "management/access_blocks")
    expect(json["data"].sole).to include("id" => client.id, "blocked" => true, "reason" => "Suspected account takeover")
  end
end
