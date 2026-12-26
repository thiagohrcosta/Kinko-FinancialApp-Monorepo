require "rails_helper"

RSpec.describe "What an account manager can approve", type: :request do
  let(:manager) { create(:user, :account_manager) }
  let(:general) { create(:user, :general_manager) }
  let(:client) { create(:user, account_manager: manager) }

  before { ensure_revenue_account }

  def approve(card, overdraft, by: manager, reason: "Good history")
    as(by, :post, "portfolio/clients/#{client.id}/application/approval", card_limit_cents: card, overdraft_limit_cents: overdraft, reason: reason)
  end

  def offer(cents, months: 12, by: manager)
    as(by, :post, "portfolio/clients/#{client.id}/loans", kind: "personal", amount_cents: cents, months: months, purpose: "Kitchen")
  end

  it "decides alone up to $10,000 in total" do
    apply_for_card(client)
    approve(5_000_00, 5_000_00)
    expect(response).to have_http_status(:ok)
    expect(client.reload.credit_card.limit_cents).to eq(5_000_00)
    expect(CreditApplication.sole).to have_attributes(status: "approved", decided_by: manager)
  end

  it "turns a larger approval into a proposal, which only a general manager decides" do
    apply_for_card(client)
    approve(10_000_00, 1_000_00, reason: "Salary moved to Kinko")
    expect(json.dig("application", "escalation")).to include("card_limit_cents" => 10_000_00, "reason" => "Salary moved to Kinko")
    expect(json.dig("can", "decide_application")).to be(false)
    expect(client.reload.credit_card).to be_nil

    approve(1_000_00, 0)
    expect(error_code).to eq("already_escalated")
    as(manager, :post, "portfolio/clients/#{client.id}/application/decline", reason: "changed my mind")
    expect(error_code).to eq("already_escalated")

    as(general, :get, "management/approvals")
    expect(json["applications"].sole).to include("proposed_by" => manager.full_name, "overdraft_limit_cents" => 1_000_00)
    approve(10_000_00, 1_000_00, by: general)
    expect(client.reload.credit_card.limit_cents).to eq(10_000_00)
  end

  it "counts everything the client could owe, so a credit can't be split" do
    apply_for_card(client)
    approve(5_000_00, 0)
    offer(5_000_00)
    expect(json["status"]).to eq("offered")
    Credit::Loans.new.accept(loan: Loan.sole)
    offer(100_00)
    expect(json["status"]).to eq("pending_approval")
    as(manager, :patch, "portfolio/clients/#{client.id}/limits", card_limit_cents: 10_000_00, overdraft_limit_cents: 0, reason: "More")
    expect(error_code).to eq("above_authority")
    expect(client.reload.credit_card.limit_cents).to eq(5_000_00)
    as(general, :patch, "portfolio/clients/#{client.id}/limits", card_limit_cents: 10_000_00, overdraft_limit_cents: 0, reason: "More")
    expect(client.reload.credit_card.limit_cents).to eq(10_000_00)
  end

  it "sends a large loan to a general manager before the client sees an offer" do
    offer(15_000_00, months: 24)
    id = json["id"]
    expect(json["status"]).to eq("pending_approval")
    as(client, :get, "loans")
    expect(json["data"].sole).to include("status" => "requested")
    as(client, :post, "loans/#{id}/acceptance")
    expect(error_code).to eq("loan_not_open")
    as(manager, :post, "portfolio/loans/#{id}/approval")
    expect(error_code).to eq("loan_not_open")

    as(general, :post, "portfolio/loans/#{id}/approval")
    expect(json).to include("status" => "offered", "manager" => manager.full_name)
    as(client, :post, "loans/#{id}/acceptance")
    expect(json["status"]).to eq("active")
    expect(balance_of(client)).to eq(15_000_00)
  end

  it "keeps proposing and approving apart: a general manager doesn't propose loans" do
    offer(500_00, by: general)
    expect(error_code).to eq("not_allowed")
    expect(Loan.count).to eq(0)
  end

  it "never lets anyone decide on their own credit" do
    apply_for_card(general)
    expect { Credit::ManagerDecisions.new.approve_application(application: CreditApplication.sole, staff: general, card_limit_cents: 1_000_00, overdraft_limit_cents: 0) }
      .to raise_error(Credit::OwnApplication)
    loan = Credit::Loans.new.request(client: general, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x")
    expect { Credit::Loans.new.approve(loan: loan, staff: general) }.to raise_error(Credit::OwnApplication)
  end

  it "answers a client's own request" do
    as(client, :post, "loans", kind: "financing", amount_cents: 8_000_00, months: 24, purpose: "Delivery van")
    id = json["id"]
    as(manager, :get, "portfolio/overview")
    expect(json.dig("work", "loan_requests").sole).to include("client_id" => client.id, "amount_cents" => 8_000_00)
    as(manager, :post, "portfolio/loans/#{id}/decline")
    expect(json.dig("error", "param")).to eq("reason")
    as(manager, :post, "portfolio/loans/#{id}/approval")
    expect(json).to include("status" => "offered", "manager" => manager.full_name)
  end

  it "leaves the credit of employees to the general managers" do
    loan = Credit::Loans.new.request(client: manager, kind: "personal", amount_cents: 500_00, months: 6, purpose: "x")
    as(manager, :post, "portfolio/loans/#{loan.public_id}/approval")
    expect(response).to have_http_status(:not_found)
    as(general, :post, "portfolio/loans/#{loan.public_id}/approval")
    expect(json["status"]).to eq("offered")
  end

  it "sends requests of clients without a manager to the general managers" do
    orphan = create(:user)
    apply_for_card(orphan)
    as(orphan, :post, "loans", kind: "personal", amount_cents: 500_00, months: 6, purpose: "Trip")
    as(general, :get, "management/approvals")
    expect(json["applications"].sole.dig("client", "id")).to eq(orphan.id)
    expect(json["loans"].sole.dig("client", "id")).to eq(orphan.id)
  end

  it "counts what is already owed, even after the limits were lowered" do
    give_credit(client, card: 10_000_00)
    buy_with_card(client, 10_000_00, installments: 12)
    as(manager, :patch, "portfolio/clients/#{client.id}/limits", card_limit_cents: 0, overdraft_limit_cents: 0, reason: "Risk")
    expect(json["exposure"]).to include("total_cents" => 10_000_00)
    offer(10_000_00)
    expect(json["status"]).to eq("pending_approval")
  end

  it "counts an overdraft in use above its limit" do
    client.primary_account.update!(overdraft_limit_cents: 5_000_00)
    spend(client, 4_000_00)
    client.primary_account.update!(overdraft_limit_cents: 0)
    expect(Credit::Authority.exposure_cents(client)).to eq(4_000_00)
  end

  it "always lets a manager take credit away, but not trade one limit for another" do
    give_credit(client, card: 5_000_00)
    offer(15_000_00, months: 24)
    as(general, :post, "portfolio/loans/#{json['id']}/approval")
    as(client, :post, "loans/#{json['id']}/acceptance")
    as(manager, :patch, "portfolio/clients/#{client.id}/limits", card_limit_cents: 1_000_00, overdraft_limit_cents: 0, reason: "Risk")
    expect(client.reload.credit_card.limit_cents).to eq(1_000_00)
    as(manager, :patch, "portfolio/clients/#{client.id}/limits", card_limit_cents: 0, overdraft_limit_cents: 1_000_00, reason: "Swap")
    expect(error_code).to eq("above_authority")
  end

  it "sends a client's large request to a general manager, and passes a refusal on" do
    as(client, :post, "loans", kind: "financing", amount_cents: 20_000_00, months: 24, purpose: "Van")
    id = json["id"]
    as(manager, :post, "portfolio/loans/#{id}/approval")
    expect(json["status"]).to eq("pending_approval")
    as(general, :post, "portfolio/loans/#{id}/decline", reason: "Too much for now")
    expect(json).to include("status" => "declined", "decision_reason" => "Too much for now")
  end

  it "declines a card request, and refuses an approval without a card limit" do
    apply_for_card(client)
    approve(0, 1_000_00)
    expect(json.dig("error", "param")).to eq("card_limit_cents")
    as(manager, :post, "portfolio/clients/#{client.id}/application/decline", reason: "Short history")
    expect(json["application"]).to be_nil
    expect(CreditApplication.sole.status).to eq("declined")
    as(manager, :patch, "portfolio/clients/#{client.id}/limits", card_limit_cents: 0, overdraft_limit_cents: 0, reason: "x")
    expect(error_code).to eq("no_credit_card")
  end
end
