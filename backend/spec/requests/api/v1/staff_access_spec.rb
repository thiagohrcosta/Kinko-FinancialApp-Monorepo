require "rails_helper"

# Who reaches what. Every staff route is listed here by hand on purpose: a new
# one has to decide who may use it.
RSpec.describe "Staff access matrix", type: :request do
  let(:manager) { create(:user, :account_manager) }
  let(:other_manager) { create(:user, :account_manager) }
  let(:general) { create(:user, :general_manager) }
  let(:client) { create(:user, account_manager: manager) }
  let(:loan) { client.primary_account.loans.create!(**Credit::LoanTerms.parse!(kind: "personal", amount_cents: 500_00, months: 6), purpose: "x", status: "requested") }

  let(:portfolio) do
    id = client.id
    [ [ :get, "portfolio/overview" ], [ :get, "portfolio/clients" ], [ :get, "portfolio/clients/#{id}" ], [ :get, "portfolio/collections" ],
      [ :patch, "portfolio/clients/#{id}/limits" ], [ :put, "portfolio/clients/#{id}/limits" ], [ :post, "portfolio/clients/#{id}/application/approval" ],
      [ :post, "portfolio/clients/#{id}/application/decline" ], [ :post, "portfolio/clients/#{id}/interactions" ],
      [ :post, "portfolio/clients/#{id}/access_block_requests" ], [ :post, "portfolio/clients/#{id}/loans" ],
      [ :post, "portfolio/interactions/1/completion" ], [ :post, "portfolio/loans/#{loan.public_id}/approval" ],
      [ :post, "portfolio/loans/#{loan.public_id}/decline" ] ]
  end

  let(:management) do
    [ [ :get, "management/overview" ], [ :get, "management/approvals" ], [ :get, "management/staff" ], [ :post, "management/staff" ],
      [ :delete, "management/staff/#{manager.id}" ], [ :post, "management/assignments" ], [ :get, "management/access_blocks" ],
      [ :post, "management/access_blocks" ], [ :delete, "management/access_blocks/#{client.id}" ], [ :get, "management/activity" ],
      [ :post, "management/access_block_requests/1/approval" ], [ :post, "management/access_block_requests/1/rejection" ] ]
  end

  it "lists every staff route" do
    routes = Rails.application.routes.routes.filter_map do |route|
      path = route.path.spec.to_s.sub("(.:format)", "")
      [ route.verb.downcase.to_sym, path.delete_prefix("/api/v1/").gsub(/:\w+/, "ID") ] if path.match?(%r{/api/v1/(portfolio|management)/})
    end
    listed = (portfolio + management).map { |verb, path| [ verb, path.gsub(%r{/(\d+|\h{8}-[\h-]+)(?=/|\z)}, "/ID") ] }
    expect(listed).to match_array(routes)
  end

  it "hides both areas from customers, businesses and admins" do
    [ create(:user), create(:user, :business), create(:user, role: "admin") ].each do |user|
      (portfolio + management).each do |verb, path|
        expect(as(user, verb, path)).to have_http_status(:not_found), "#{user.role} #{verb} #{path}: #{response.status}"
      end
    end
  end

  it "asks for a session, and never accepts an API key" do
    key = MerchantApiKey.issue!(user: create(:user, :business, :general_manager), name: "Store")
    (portfolio + management).each do |verb, path|
      public_send(verb, "/api/v1/#{path}")
      expect(response).to have_http_status(:unauthorized)
      public_send(verb, "/api/v1/#{path}", headers: api_key_headers(key))
      expect(response).to have_http_status(:unauthorized)
    end
  end

  it "keeps the management area from account managers" do
    management.each { |verb, path| expect(as(manager, verb, path)).to have_http_status(:not_found) }
    expect(manager.reload).to be_account_manager
  end

  it "keeps a client from every other account manager" do
    portfolio.select { |_, path| path.include?(client.id.to_s) || path.include?(loan.public_id) }.each do |verb, path|
      expect(as(other_manager, verb, path, reason: "x", kind: "note", body: "x", card_limit_cents: 0, overdraft_limit_cents: 0, amount_cents: 500_00,
                months: 6, purpose: "x")).to have_http_status(:not_found)
    end
    as(other_manager, :get, "portfolio/clients")
    expect(json["data"]).to be_empty
    as(other_manager, :get, "portfolio/clients", manager_id: manager.id)
    expect(json["data"]).to be_empty
  end

  it "reads the role from the database, so a dismissed manager loses access at once" do
    as(manager, :get, "portfolio/overview")
    expect(response).to have_http_status(:ok)
    manager.update!(role: "customer")
    as(manager, :get, "portfolio/overview")
    expect(response).to have_http_status(:not_found)
  end

  it "never lets a sign-up choose a role or a manager" do
    params = attributes_for(:user).merge(role: "general_manager", account_manager_id: manager.id)
    post "/api/v1/auth/register", params: params, as: :json
    expect(response).to have_http_status(:created)
    expect(User.last).to have_attributes(role: "customer", account_manager_id: nil)
    expect(json["user"].keys & %w[account_manager_id session_version access_blocked_at access_blocked_reason]).to be_empty
  end

  it "opens the credit admin area to general managers, not to account managers" do
    as(general, :get, "admin/credit_applications")
    expect(response).to have_http_status(:ok)
    as(manager, :get, "admin/credit_applications")
    expect(response).to have_http_status(:not_found)
  end
end
