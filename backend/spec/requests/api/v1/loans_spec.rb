require "rails_helper"

RSpec.describe "A customer's loans", type: :request do
  let(:customer) { create(:user) }

  before { ensure_revenue_account }

  it "shows every cost before the customer accepts" do
    as(customer, :post, "loans", kind: "personal", amount_cents: 1_000_00, months: 12, purpose: "Trip")
    expect(response).to have_http_status(:created)
    id = json["id"]
    expect(json).to include("status" => "requested", "installment_cents" => 88_85, "monthly_rate_bps" => 100)
    as(customer, :get, "loans/#{id}")
    expect(json["schedule"].size).to eq(12)
    expect(json["schedule"].sum { |p| p["amount_cents"] }).to eq(json["total_cents"])
    as(customer, :post, "loans", kind: "personal", amount_cents: 1_000_00, months: 12, purpose: "Trip")
    expect(error_code).to eq("loan_proposal_exists")
    as(customer, :post, "loans/#{id}/refusal")
    expect(json["status"]).to eq("refused")
  end

  it "pays installments, pays off and sets the automatic debit" do
    loan = lend(customer, 1_000_00)
    fund(customer, 100_00)
    path = "loans/#{loan.public_id}"
    2.times { as(customer, :post, "#{path}/installments/1/payment") }
    expect(json["installments"].map { |i| i["status"] }.tally).to eq("paid" => 1, "open" => 11)
    as(customer, :post, "#{path}/installments/99/payment")
    expect(response).to have_http_status(:not_found)
    as(customer, :patch, path, autopay: "yes")
    expect(json.dig("error", "param")).to eq("autopay")
    as(customer, :patch, path, autopay: true)
    expect(json["autopay"]).to be(true)
    as(customer, :post, "#{path}/payoff")
    expect(json).to include("status" => "paid", "outstanding_cents" => 0)
  end

  it "belongs to its owner only" do
    loan = lend(customer, 1_000_00)
    stranger = create(:user)
    [ [ :get, "" ], [ :patch, "" ], [ :post, "/acceptance" ], [ :post, "/refusal" ], [ :post, "/payoff" ], [ :post, "/installments/1/payment" ] ].each do |verb, action|
      expect(as(stranger, verb, "loans/#{loan.public_id}#{action}", autopay: true)).to have_http_status(:not_found)
    end
  end

  it "can't receive transfers on the loan's ledger account" do
    loan = lend(customer, 1_000_00)
    as(customer, :post, "transfers", destination_account_uuid: loan.ledger_account.uuid, amount_cents: 100)
    expect(response).to have_http_status(:not_found)
  end

  it "charges only the amount the customer confirmed" do
    loan = lend(customer, 1_000_00)
    path = "loans/#{loan.public_id}"
    as(customer, :post, "#{path}/installments/1/payment", expected_cents: "ten")
    expect(json.dig("error", "param")).to eq("expected_cents")
    as(customer, :post, "#{path}/installments/1/payment", expected_cents: 1)
    expect([ response.status, error_code ]).to eq([ 409, "loan_amount_changed" ])
    as(customer, :post, "#{path}/installments/1/payment", expected_cents: loan.installments.first.amount_cents)
    expect(json["installments"].first["status"]).to eq("paid")
    as(customer, :post, "#{path}/payoff", expected_cents: 1)
    expect(error_code).to eq("loan_amount_changed")
  end

  it "accepts an offer, states what a late payment costs and stops showing a schedule" do
    offer = Credit::Loans.new.offer(manager: create(:user, :account_manager), client: customer, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x")
    as(customer, :get, "loans/#{offer.public_id}")
    expect(json["terms"]).to include("late_fee_bps" => 200, "late_monthly_rate_bps" => 100)
    expect(json).to include("schedule" => be_present, "settles_first_cents" => 0)
    2.times { as(customer, :post, "loans/#{offer.public_id}/acceptance", autopay: true) }
    expect(json).to include("status" => "active", "autopay" => true)
    expect(balance_of(customer)).to eq(500_00)
    as(customer, :get, "loans/#{offer.public_id}")
    expect(json["schedule"]).to be_nil
  end
end
