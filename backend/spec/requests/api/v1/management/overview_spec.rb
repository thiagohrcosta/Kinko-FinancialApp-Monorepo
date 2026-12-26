require "rails_helper"

RSpec.describe "The general manager's bank", type: :request do
  let(:general) { create(:user, :general_manager) }
  let(:closer) { create(:user, :account_manager, full_name: "Clara Closer") }
  let(:idle) { create(:user, :account_manager, full_name: "Ivan Idle") }

  before { ensure_revenue_account }

  # The seeds may already be in the database: compare with what was there.
  def overview = as(general, :get, "management/overview", days: 30).then { json }

  it "explains every cent: cash = deposits + own money - credit" do
    before = overview["money"]
    client = create(:user, account_manager: closer)
    deposit(client, 2_000_00)
    loan = lend(client, 1_000_00, manager: closer)
    Credit::PayLoan.new.installment(loan: loan, number: 1)

    money = overview["money"]
    change = money.to_h { |key, value| [ key, value.to_i - before[key].to_i ] }
    first = loan.installments.first
    expect(change).to include("cash_cents" => 2_000_00, "loans_cents" => 1_000_00 - first.principal_cents, "own_money_cents" => first.interest_cents,
                              "ledger_difference_cents" => 0)
    expect(money["cash_cents"]).to eq(money["deposits_cents"] + money["own_money_cents"] - money["credit_cents"])
  end

  it "shows a ledger that doesn't add up" do
    before = overview.dig("money", "ledger_difference_cents")
    fund(create(:user), 5_00)
    expect(overview.dig("money", "ledger_difference_cents") - before).to eq(5_00)
  end

  it "tells who is closing contracts and who isn't" do
    idle
    client = create(:user, account_manager: closer)
    lend(client, 3_000_00, manager: closer)
    apply_for_card(client)
    Credit::ManagerDecisions.new.approve_application(application: CreditApplication.sole, staff: closer, card_limit_cents: 10_000_00, overdraft_limit_cents: 0)
    Credit::ManagerDecisions.new.approve_application(application: CreditApplication.sole, staff: general, card_limit_cents: 10_000_00, overdraft_limit_cents: 0)

    data = overview
    rows = data["managers"].index_by { |m| m["name"] }
    expect(rows["Clara Closer"]).to include("contracts" => 2, "loan_volume_cents" => 3_000_00, "card_volume_cents" => 10_000_00, "clients" => 1)
    expect(rows["Ivan Idle"]).to include("contracts" => 0, "clients" => 0, "last_contract_at" => nil)
    expect(data["people"]).to include("account_managers" => 2, "general_managers" => 1)
    expect(data["growth"]["months"].size).to eq(12)
    expect(data["growth"]["months"].last["month"]).to eq(Date.current.strftime("%Y-%m"))

    travel 31.days
    expect(overview["managers"].map { |m| m["contracts"] }).to eq([ 0, 0 ])
  end

  it "measures what is overdue by age" do
    before = overview["risk"]
    lend(create(:user), 1_000_00, on: 100.days.ago.to_date)
    risk = overview["risk"]
    expect(risk["overdue_clients"] - before["overdue_clients"]).to eq(1)
    expect(risk["aging"].sum { |b| b["amount_cents"] }).to eq(risk["overdue_cents"])
  end

  describe "the team" do
    it "hires a customer by email and gives them clients, who come back when they leave" do
      person = create(:user, full_name: "New Hire")
      clients = create_list(:user, 2)
      as(general, :post, "management/staff", email: person.email.upcase)
      expect(response).to have_http_status(:created)
      as(general, :post, "management/assignments", client_ids: clients.map(&:id), manager_id: person.id)
      expect(json).to eq("assigned" => 2, "manager_id" => person.id)

      as(general, :delete, "management/staff/#{person.id}")
      expect(person.reload.role).to eq("customer")
      expect(clients.map { |c| c.reload.account_manager_id }).to eq([ nil, nil ])
      as(general, :get, "management/activity", views: false)
      expect(json["data"].map { |e| e["action"] }).to eq(%w[staff.dismissed client.assigned client.assigned staff.hired])
    end

    it "can't hire someone who already works here, or dismiss a general manager" do
      as(general, :post, "management/staff", email: general.email)
      expect(error_code).to eq("not_a_customer")
      as(general, :delete, "management/staff/#{create(:user, :general_manager).id}")
      expect(response).to have_http_status(:not_found)
    end

    it "assigns customers to account managers only" do
      as(general, :post, "management/assignments", client_ids: [ create(:user).id ])
      expect(json.dig("error", "message")).to include("manager_id is required")
      as(general, :post, "management/assignments", client_ids: [ create(:user).id ], manager_id: create(:user).id)
      expect(json.dig("error", "param")).to eq("manager_id")
      as(general, :post, "management/assignments", client_ids: [ closer.id ], manager_id: idle.id)
      expect(response).to have_http_status(:not_found)
    end
  end

  it "pages the activity log" do
    client = create(:user)
    51.times { AdminAuditEvent.record!(admin: general, action: "client.view", subject: client) }
    as(general, :get, "management/activity")
    expect(json["data"].size).to eq(50)
    as(general, :get, "management/activity", before: json["next_before"])
    expect(json).to include("next_before" => nil)
    expect(json["data"].sole["about"]).to include("id" => client.id)
  end

  it "lists the team, managers with their numbers and everyone else" do
    closer
    as(general, :get, "management/staff", days: 90)
    expect(json).to include("days" => 90)
    expect(json["managers"].map { |m| m["name"] }).to eq([ "Clara Closer" ])
    expect(json["others"].map { |o| o["id"] }).to include(general.id)
  end
end
