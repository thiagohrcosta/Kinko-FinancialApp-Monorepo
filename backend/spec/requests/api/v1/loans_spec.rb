require "rails_helper"

RSpec.describe "A customer's loans", type: :request do
  let(:customer) { create(:user) }

  before { ensure_revenue_account }

  it "shows every cost before the customer accepts" do
    as(customer, :post, "loans", kind: "personal", amount_cents: 1_000_00, months: 12, purpose: "Trip")
    expect(response).to have_http_status(:created)
    id = json["id"]
    expect(json).to include("status" => "requested", "installment_cents" => 94_56, "monthly_rate_bps" => 200)
    as(customer, :get, "loans/#{id}")
    expect(json["schedule"].size).to eq(12)
    expect(json["schedule"].sum { |p| p["amount_cents"] }).to eq(json["total_cents"])
    as(customer, :post, "loans", kind: "personal", amount_cents: 1_000_00, months: 12, purpose: "Trip")
    expect(error_code).to eq("loan_proposal_exists")
    as(customer, :post, "loans/#{id}/refuse")
    expect(json["status"]).to eq("refused")
  end

  it "pays installments, pays off and sets the automatic debit" do
    loan = lend(customer, 1_000_00)
    fund(customer, 100_00)
    path = "loans/#{loan.public_id}"
    2.times { as(customer, :post, "#{path}/installments/1/pay") }
    expect(json["installments"].map { |i| i["status"] }.tally).to eq("paid" => 1, "open" => 11)
    as(customer, :post, "#{path}/installments/99/pay")
    expect(response).to have_http_status(:not_found)
    as(customer, :patch, path, autopay: "yes")
    expect(json.dig("error", "param")).to eq("autopay")
    as(customer, :patch, path, autopay: true)
    expect(json["autopay"]).to be(true)
    as(customer, :post, "#{path}/pay_off")
    expect(json).to include("status" => "paid", "outstanding_cents" => 0)
  end

  it "belongs to its owner only" do
    loan = lend(customer, 1_000_00)
    stranger = create(:user)
    [ [ :get, "" ], [ :patch, "" ], [ :post, "/accept" ], [ :post, "/refuse" ], [ :post, "/pay_off" ], [ :post, "/installments/1/pay" ] ].each do |verb, action|
      expect(as(stranger, verb, "loans/#{loan.public_id}#{action}", autopay: true)).to have_http_status(:not_found)
    end
  end

  it "can't receive transfers on the loan's ledger account" do
    loan = lend(customer, 1_000_00)
    as(customer, :post, "transfers", destination_account_uuid: loan.ledger_account.uuid, amount_cents: 100)
    expect(response).to have_http_status(:not_found)
  end
end
