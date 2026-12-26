require "rails_helper"

RSpec.describe "Credit card API", type: :request do
  let(:customer) { create(:user) }
  let(:store) { create(:user, :business) }
  let(:admin) { create(:user, role: "admin") }
  let(:charge) { create(:payment_request, merchant: store, amount_cents: 1_200_00, max_installments: 12, success_url: "https://shop.example/ok") }

  before { ensure_revenue_account }

  def request_authorization(account: customer.primary_account.uuid, installments: 12)
    post "/api/v1/checkout/#{charge.code}/card_authorizations", params: { account_uuid: account, installments: installments }, as: :json
  end

  def verify(id, code)
    post "/api/v1/checkout/#{charge.code}/card_authorizations/#{id}/verify", params: { authorization_code: code }, as: :json
  end

  def app_authorizations(user = customer)
    get "/api/v1/card_authorizations", headers: jwt_headers(user)
    expect(json["has_card"]).to be(user.credit_card.present?)
    json["data"]
  end

  describe "paying with the card" do
    let!(:card) { give_credit(customer, card: 5_000_00) }

    it "goes from the checkout to the app and back, and tells the store" do
      WebhookEndpoint.create!(user: store, url: "https://merchant.example/hooks")
      request_authorization
      expect(response).to have_http_status(:created)
      id = json["id"]
      expect(json.keys).to contain_exactly("object", "id", "status", "code_expires_at", "approval_expires_at", "plan")
      expect(response.body).not_to include(customer.full_name)

      shown = app_authorizations.sole
      expect(shown).to include("merchant_name" => "Acme Motors", "code" => /\A\d{6}\z/, "status" => "awaiting_code")

      verify(id, shown["code"])
      expect(json["status"]).to eq("awaiting_approval")

      prompt = app_authorizations.sole
      expect(prompt).to include("code" => nil, "within_limit" => true)
      expect(prompt["plan"]).to include("installments" => 12, "installment_cents" => 100_00, "total_cents" => 1_200_00, "interest_free" => true)

      2.times { post "/api/v1/card_authorizations/#{id}/approve", headers: jwt_headers(customer) }
      expect(response).to have_http_status(:ok)
      expect(json["status"]).to eq("approved")

      get "/api/v1/checkout/#{charge.code}"
      expect(json).to include("status" => "paid", "payment_method" => "credit_card", "installments" => 12)
      expect(balance_of(store)).to eq(1_140_00)

      event = WebhookDelivery.sole.payload["data"]
      expect(event).to include("payment_method" => "credit_card", "installments" => 12, "fee_cents" => 60_00)
      expect(event.to_json).not_to match(/limit|card_number|credit_card_id/)
    end

    it "charges nothing when the customer says no, and lets them try again" do
      request_authorization
      id = json["id"]
      verify(id, app_authorizations.sole["code"])
      post "/api/v1/card_authorizations/#{id}/deny", headers: jwt_headers(customer)
      post "/api/v1/card_authorizations/#{id}/approve", headers: jwt_headers(customer)

      expect(error_code).to eq("authorization_not_pending")
      expect(charge.reload).to be_pending
      request_authorization
      expect(response).to have_http_status(:created)
    end

    it "can't be approved before the code was typed on the checkout page" do
      request_authorization
      post "/api/v1/card_authorizations/#{json['id']}/approve", headers: jwt_headers(customer)
      expect(error_code).to eq("authorization_not_pending")
      expect(LedgerEntry.count).to eq(0)
    end

    it "expires the code after one minute" do
      request_authorization
      id = json["id"]
      code = CardAuthorization.sole.code
      travel 61.seconds
      verify(id, code)
      expect(error_code).to eq("authorization_expired")
      expect(app_authorizations).to be_empty
    end

    it "accepts the code only once" do
      request_authorization
      id = json["id"]
      code = CardAuthorization.sole.code
      2.times { verify(id, code) }
      expect(error_code).to eq("authorization_not_pending")
    end

    it "locks the authorization after five wrong codes, even if the sixth is right" do
      request_authorization
      id = json["id"]
      right = CardAuthorization.sole.code
      wrong = right == "000000" ? "111111" : "000000"
      4.times { verify(id, wrong) }
      expect(error_code).to eq("invalid_authorization_code")
      verify(id, wrong)
      expect(response).to have_http_status(:too_many_requests)
      verify(id, right)
      expect(error_code).to eq("authorization_not_pending")
    end

    it "limits how often an account can be asked" do
      6.times { request_authorization }
      expect(response).to have_http_status(:too_many_requests)
      expect(error_code).to eq("too_many_attempts")
    end

    it "is visible to the card's owner only" do
      request_authorization
      id = json["id"]
      other = create(:user).tap { |u| give_credit(u) }
      expect(app_authorizations(other)).to be_empty
      post "/api/v1/card_authorizations/#{id}/approve", headers: jwt_headers(other)
      expect(response).to have_http_status(:not_found)
      post "/api/v1/card_authorizations/#{id}/approve"
      expect(response).to have_http_status(:unauthorized)
    end

    it "can't use an authorization of one charge on another" do
      request_authorization
      other = create(:payment_request, merchant: store, max_installments: 12)
      get "/api/v1/checkout/#{other.code}/card_authorizations/#{json['id']}"
      expect(response).to have_http_status(:not_found)
    end

    it "refuses more installments than the store allows, test charges and stores without the card" do
      request_authorization(installments: 13)
      expect(error_code).to eq("invalid_installments")
      charge.update!(max_installments: 0)
      request_authorization(installments: 1)
      expect(error_code).to eq("card_not_accepted")
      charge.update!(livemode: false)
      request_authorization
      expect(error_code).to eq("test_mode_charge")
    end
  end

  it "tells a customer without a card to choose another payment method" do
    request_authorization
    expect(response).to have_http_status(:unprocessable_content)
    expect(error_code).to eq("no_credit_card")
    expect(error_message).to include("another payment method")
    request_authorization(account: SecureRandom.uuid)
    expect(error_code).to eq("account_not_found")
  end

  describe "stores" do
    let(:key) { MerchantApiKey.issue!(user: store, name: "Store") }

    def create_charge(headers: {}, **params)
      post "/api/v1/merchant/payment_requests", params: { amount_cents: 100_00, description: "Order" }.merge(params),
                                                headers: api_key_headers(key).merge(headers), as: :json
    end

    it "don't accept the card (and its fee) until they turn it on" do
      create_charge
      expect(json["max_installments"]).to eq(0)

      patch "/api/v1/merchant/card_settings", params: { max_installments: 6, interest_free_installments: false },
                                              headers: jwt_headers(store), as: :json
      expect(json).to include("max_installments" => 6, "fee_bps" => 500)
      create_charge
      expect(json).to include("max_installments" => 6, "interest_free_installments" => false)
      create_charge(max_installments: 3, interest_free_installments: true)
      expect(json).to include("max_installments" => 3, "interest_free_installments" => true)
    end

    it "can't change the settings with an API key, or send nonsense" do
      patch "/api/v1/merchant/card_settings", params: { max_installments: 6 }, headers: api_key_headers(key), as: :json
      expect(error_code).to eq("session_required")
      [ 13, -1, "abc", 2.5 ].each do |value|
        create_charge(max_installments: value)
        expect(error_code).to eq("parameter_invalid")
      end
    end

    it "keep idempotency when the defaults change, and a conflict when the parameter does" do
      create_charge(headers: { "Idempotency-Key" => "o1" })
      id = json["id"]
      store.update!(card_max_installments: 12)
      create_charge(headers: { "Idempotency-Key" => "o1" })
      expect(json["id"]).to eq(id)
      create_charge(headers: { "Idempotency-Key" => "o1" }, max_installments: 2)
      expect(error_code).to eq("idempotency_conflict")
    end

    it "can simulate a card payment in test mode without touching the ledger" do
      test_key = MerchantApiKey.issue!(user: store, name: "Test", livemode: false)
      post "/api/v1/merchant/payment_requests", params: { amount_cents: 100_00, description: "T", max_installments: 12 },
                                                headers: api_key_headers(test_key), as: :json
      post "/api/v1/merchant/payment_requests/#{json['id']}/simulate_payment", params: { installments: 10 },
                                                                               headers: api_key_headers(test_key), as: :json
      expect(json).to include("status" => "paid", "payment_method" => "credit_card", "installments" => 10, "fee_cents" => 5_00)
      expect(LedgerEntry.count).to eq(0)
    end
  end

  describe "applying" do
    def apply(day = 10) = post("/api/v1/credit_card/application", params: { due_day: day }, headers: jwt_headers(customer), as: :json)

    it "waits for an admin, who sees the score and sets both limits" do
      apply
      expect(json).to include("status" => "pending")
      apply
      expect(error_code).to eq("credit_application_exists")

      get "/api/v1/admin/credit_applications", headers: jwt_headers(admin)
      id = json["data"].sole["id"]
      get "/api/v1/admin/credit_applications/#{id}", headers: jwt_headers(admin)
      expect(json["score"]).to include("score", "points", "suggested_limit_cents")
      expect(response.body).not_to include(customer.document_number)

      post "/api/v1/admin/credit_applications/#{id}/approve", params: { card_limit_cents: 3_000_00, overdraft_limit_cents: 0 },
                                                              headers: jwt_headers(admin), as: :json
      expect(error_code).to eq("parameter_invalid")
      2.times do
        post "/api/v1/admin/credit_applications/#{id}/approve", params: { card_limit_cents: 5_000_00, overdraft_limit_cents: 1_000_00 },
                                                                headers: jwt_headers(admin), as: :json
      end
      expect(error_code).to eq("application_already_decided")

      get "/api/v1/credit_card", headers: jwt_headers(customer)
      expect(json["card"]).to include("limit_cents" => 5_000_00, "available_cents" => 5_000_00, "due_day" => 10)
      expect(json["overdraft"]).to include("limit_cents" => 1_000_00)
      expect(AdminAuditEvent.pluck(:action)).to eq(%w[credit_application.view credit_application.approved])
    end

    it "can be declined with a reason, and only then does the customer see it" do
      apply
      application = CreditApplication.sole
      post "/api/v1/admin/credit_applications/#{application.public_id}/decline", params: { reason: "Short history" },
                                                                                 headers: jwt_headers(admin), as: :json
      get "/api/v1/credit_card", headers: jwt_headers(customer)
      expect(json).to include("card" => nil)
      expect(json["application"]).to include("status" => "declined", "reason" => "Short history")
      expect(json["application"]).not_to include("score")
    end

    it "refuses an invalid due day" do
      apply(31)
      expect(response).to have_http_status(:unprocessable_content)
    end

    it "never lets admins decide on their own credit" do
      own = CreditApplication.create!(user: admin, due_day: 5)
      post "/api/v1/admin/credit_applications/#{own.public_id}/approve", params: { card_limit_cents: 20_000_00, overdraft_limit_cents: 0 },
                                                                         headers: jwt_headers(admin), as: :json
      expect(response).to have_http_status(:forbidden)
      card = give_credit(admin)
      patch "/api/v1/admin/credit_cards/#{card.public_id}", params: { card_limit_cents: 20_000_00, overdraft_limit_cents: 0, reason: "x" },
                                                            headers: jwt_headers(admin), as: :json
      expect(response).to have_http_status(:forbidden)
    end
  end

  describe "the admin area" do
    it "doesn't exist for anyone else" do
      application = CreditApplication.create!(user: customer, due_day: 5)
      key = MerchantApiKey.issue!(user: store, name: "Store")
      paths = [ [ :get, "/api/v1/admin/credit_applications" ], [ :get, "/api/v1/admin/credit_applications/#{application.public_id}" ],
                [ :post, "/api/v1/admin/credit_applications/#{application.public_id}/approve" ],
                [ :post, "/api/v1/admin/credit_applications/#{application.public_id}/decline" ],
                [ :get, "/api/v1/admin/credit_cards" ], [ :patch, "/api/v1/admin/credit_cards/x" ] ]
      paths.each do |verb, path|
        [ customer, store ].each do |user|
          public_send(verb, path, headers: jwt_headers(user))
          expect(response).to have_http_status(:not_found)
        end
        public_send(verb, path, headers: api_key_headers(key))
        expect(response).to have_http_status(:unauthorized)
        public_send(verb, path)
        expect(response).to have_http_status(:unauthorized)
      end
      expect(application.reload).to be_pending
    end

    it "can't be reached by signing up as an admin" do
      post "/api/v1/auth/register", params: attributes_for(:user).merge(user_type: "individual", role: "admin", card_max_installments: 12), as: :json
      expect(response).to have_http_status(:created)
      expect(User.order(:id).last).to have_attributes(role: "customer", card_max_installments: 0)
    end

    it "changes limits with an audit record" do
      card = give_credit(customer, card: 1_000_00)
      patch "/api/v1/admin/credit_cards/#{card.public_id}", params: { card_limit_cents: 2_000_00, overdraft_limit_cents: 1_000_00, reason: "Good history" },
                                                            headers: jwt_headers(admin), as: :json
      expect(json).to include("limit_cents" => 2_000_00, "overdraft_limit_cents" => 1_000_00)
      expect(AdminAuditEvent.sole.details).to include("reason" => "Good history", "before" => { "card_limit_cents" => 1_000_00, "overdraft_limit_cents" => 0 })
    end
  end

  describe "invoices" do
    let!(:card) { give_credit(customer, card: 5_000_00) }

    it "lists, shows and pays them, and hides other customers'" do
      buy_with_card(customer, 90_00, installments: 3)
      fund(customer, 100_00)
      get "/api/v1/credit_card/invoices", headers: jwt_headers(customer)
      expect(json["data"].map { |i| i["outstanding_cents"] }).to eq([ 30_00 ] * 3)
      id = json["data"].last["id"]

      get "/api/v1/credit_card/invoices/#{id}", headers: jwt_headers(customer)
      expect(json["lines"].sole).to include("installment_number" => 1, "installments" => 3, "amount_cents" => 30_00)

      2.times do
        post "/api/v1/credit_card/invoices/#{id}/pay", params: { amount_cents: 10_00 }, as: :json,
                                                       headers: jwt_headers(customer).merge("Idempotency-Key" => "p1")
      end
      expect(json["outstanding_cents"]).to eq(20_00)
      expect(balance_of(customer)).to eq(90_00)

      other = create(:user).tap { |u| give_credit(u) }
      get "/api/v1/credit_card/invoices/#{id}", headers: jwt_headers(other)
      expect(response).to have_http_status(:not_found)
    end

    it "changes automatic debit and due day" do
      patch "/api/v1/credit_card", params: { autopay: true, due_day: 20 }, headers: jwt_headers(customer), as: :json
      expect(json["card"]).to include("autopay" => true, "due_day" => 20)
    end
  end

  it "keeps the card's ledger account out of transfers, payouts and the account list" do
    card = give_credit(customer)
    fund(store, 100_00)
    post "/api/v1/transfers", params: { destination_account_uuid: card.ledger_account.uuid, amount_cents: 1_00 }, headers: jwt_headers(store), as: :json
    expect(response).to have_http_status(:not_found)
    get "/api/v1/accounts", headers: jwt_headers(customer)
    expect(json.map { |a| a["uuid"] }).to eq([ customer.primary_account.uuid ])
  end

  it "says before paying how much of the overdraft a payment uses" do
    customer.primary_account.update!(overdraft_limit_cents: 2_000_00)
    fund(customer, 1_000_00)
    get "/api/v1/payment_requests/#{charge.code}", headers: jwt_headers(customer)
    expect(json["payer"]).to include("balance_cents" => 1_000_00, "available_cents" => 3_000_00, "sufficient_funds" => true, "overdraft_used_cents" => 200_00)
    expect(json["credit_terms"]).to include("overdraft_free_days" => 15, "monthly_rate_bps" => 100, "late_fee_bps" => 200)
  end

  it "refuses an unknown status, and lists the cards for admins" do
    card = give_credit(customer)
    get "/api/v1/admin/credit_applications", params: { status: "nope" }, headers: jwt_headers(admin)
    expect(error_code).to eq("parameter_invalid")
    get "/api/v1/admin/credit_cards", headers: jwt_headers(admin)
    expect(json["data"].sole).to include("id" => card.public_id, "overdue_cents" => 0)
  end

  it "shows a due invoice and an overdraft in use, and refuses a payment without money" do
    card = give_credit(customer, overdraft: 1_000_00)
    buy_with_card(customer, 1_500_00)
    spend(customer, 50_00)
    invoice = card.invoices.sole
    run_day(invoice.closes_on)
    get "/api/v1/credit_card", headers: jwt_headers(customer)
    expect(json.dig("card", "due_invoices").sole).to include("id" => invoice.public_id, "status" => "closed")
    expect(json["overdraft"]).to include("used_cents" => 50_00, "negative_since" => Date.current.iso8601,
                                         "interest_starts_on" => (Date.current + 15).iso8601, "blocks_on" => (Date.current + 30).iso8601)
    post "/api/v1/credit_card/invoices/#{invoice.public_id}/pay", headers: jwt_headers(customer), as: :json
    expect(error_code).to eq("insufficient_funds")
  end

  it "lets the store read its card settings, and refuses invalid ones" do
    get "/api/v1/merchant/card_settings", headers: jwt_headers(store)
    expect(json).to include("max_installments" => 0, "fee_bps" => 500)
    [ [ { max_installments: 13 }, "max_installments" ], [ { max_installments: 3, interest_free_installments: "maybe" }, "interest_free_installments" ] ].each do |params, field|
      patch "/api/v1/merchant/card_settings", params: params, headers: jwt_headers(store), as: :json
      expect(json.dig("error", "param")).to eq(field)
    end
  end

  it "expires an approval that comes too late, and charges nothing" do
    give_credit(customer)
    request_authorization
    id = json["id"]
    verify(id, app_authorizations.sole["code"])
    travel 1.day
    post "/api/v1/card_authorizations/#{id}/approve", headers: jwt_headers(customer)
    expect(error_code).to eq("authorization_expired")
    expect(CardAuthorization.sole.status).to eq("expired")
    expect(customer.credit_card.debt_cents).to eq(0)
  end
end
