require "rails_helper"

RSpec.describe "An account manager's clients", type: :request do
  let(:manager) { create(:user, :account_manager, full_name: "Mia Manager") }
  let!(:client) { create(:user, full_name: "Ana Client", account_manager: manager) }
  let!(:debtor) { create(:user, full_name: "Dan Debtor", account_manager: manager) }

  before { ensure_revenue_account }

  def names = json["data"].map { |c| c["name"] }

  it "lists, searches and filters the portfolio" do
    fund(client, 300_00)
    lend(debtor, 1_000_00, on: 3.months.ago.to_date)
    as(manager, :get, "portfolio/clients")
    expect(names).to eq([ "Ana Client", "Dan Debtor" ])
    expect(json["data"].first).to include("balance_cents" => 300_00, "credit_cents" => 0, "overdue_cents" => 0)
    expect(json["data"].last).to include("credit_cents" => 1_000_00, "overdue_cents" => be_positive)

    as(manager, :get, "portfolio/clients", filter: "overdue")
    expect(names).to eq([ "Dan Debtor" ])
    as(manager, :get, "portfolio/clients", q: "ana")
    expect(names).to eq([ "Ana Client" ])
    as(manager, :get, "portfolio/clients", q: "%")
    expect(names).to be_empty
    as(manager, :get, "portfolio/clients", filter: "nope")
    expect(error_code).to eq("parameter_invalid")
  end

  it "shows one client, without the document or who they pay, and records the view" do
    fund(client, 300_00)
    spend(client, 50_00, to: create(:user, full_name: "Secret Payee"))
    as(manager, :get, "portfolio/clients/#{client.id}")
    expect(json["account"]).to include("balance_cents" => 250_00)
    expect(json["can"]).to include("offer_loan" => true, "request_access_block" => true, "block_access" => false)
    expect(response.body).not_to include("Secret Payee")
    expect(response.body).not_to include(client.document_number)
    expect(AdminAuditEvent.sole).to have_attributes(admin: manager, action: "client.view", subject_id: client.id)
  end

  it "keeps the contact history, with follow-ups and promises" do
    path = "portfolio/clients/#{debtor.id}/interactions"
    as(manager, :post, path, kind: "collection", body: "Will pay on Friday", promised_cents: 200_00)
    expect(json.dig("error", "param")).to eq("follow_up_on")
    as(manager, :post, path, kind: "call", body: "x", follow_up_on: "yesterday")
    expect(json.dig("error", "param")).to eq("follow_up_on")
    as(manager, :post, path, kind: "collection", body: "Will pay on Friday", promised_cents: 200_00, follow_up_on: 2.days.from_now.to_date)
    id = json["id"]

    as(manager, :get, "portfolio/overview")
    expect(json.dig("work", "follow_ups")).to be_empty
    travel 2.days
    as(manager, :get, "portfolio/overview")
    expect(json.dig("work", "follow_ups").sole).to include("client_name" => "Dan Debtor", "promised_cents" => 200_00)
    as(create(:user, :account_manager), :post, "portfolio/interactions/#{id}/completion")
    expect(response).to have_http_status(:not_found)
    as(manager, :post, "portfolio/interactions/#{id}/completion")
    expect(json["follow_up_done_at"]).to be_present
  end

  it "orders the collections queue by age, with the last contact" do
    lend(debtor, 1_000_00, on: 100.days.ago.to_date)
    lend(client, 5_000_00, on: 40.days.ago.to_date)
    ClientInteraction.create!(client: debtor, author: manager, kind: "call", body: "No answer")
    as(manager, :get, "portfolio/collections")
    expect(json["data"].map { |r| r["client_name"] }).to eq([ "Dan Debtor", "Ana Client" ])
    expect(json["data"].first).to include("bucket" => "61-90")
    expect(json["data"].first["last_contact_at"]).to be_present
    expect(json["total_cents"]).to eq(json["data"].sum { |r| r["overdue_cents"] })
    expect(json["aging"].sum { |b| b["amount_cents"] }).to eq(json["total_cents"])
  end

  it "suggests clients with money and no credit product" do
    fund(client, 900_00)
    lend(debtor, 1_000_00)
    as(manager, :get, "portfolio/overview")
    expect(json["opportunities"].map { |o| o["client_name"] }).to eq([ "Ana Client" ])
    expect(json).to include("clients" => 2, "credit_cents" => 1_000_00, "deposits_cents" => 1_900_00)
    expect(json["performance"]).to include("contracts" => 1, "loan_volume_cents" => 1_000_00)
  end

  it "filters by login, card and manager" do
    general = create(:user, :general_manager)
    orphan = create(:user, full_name: "Zoe Orphan")
    give_credit(client)
    debtor.update!(access_blocked_at: Time.current, access_blocked_reason: "x")
    as(manager, :get, "portfolio/clients", filter: "blocked")
    expect(names).to eq([ "Dan Debtor" ])
    as(manager, :get, "portfolio/clients", filter: "no_card")
    expect(names).to eq([ "Dan Debtor" ])
    as(general, :get, "portfolio/clients", filter: "unassigned", q: "Zoe")
    expect(names).to eq([ orphan.full_name ])
    as(general, :get, "portfolio/clients", manager_id: manager.id)
    expect(names).to eq([ "Ana Client", "Dan Debtor" ])
  end

  it "counts overdue invoices and old overdrafts as late" do
    card = give_credit(client)
    buy_with_card(client, 300_00)
    invoice = card.invoices.sole
    debtor.primary_account.update!(overdraft_limit_cents: 1_000_00)
    spend(debtor, 400_00)
    since = Date.current
    run_day(invoice.due_on + 1)

    users = User.where(id: [ client.id, debtor.id ])
    expect(Staff::Delinquency.new(users, today: invoice.due_on + 1)[client.id].debts.sole)
      .to have_attributes(kind: "card_invoice", amount_cents: invoice.reload.outstanding_cents, days_late: 1)
    expect(Staff::Delinquency.new(users, today: since + 15)[debtor.id]).to be_nil
    expect(Staff::Delinquency.new(users, today: since + 20)[debtor.id].debts.sole).to have_attributes(kind: "overdraft", amount_cents: -debtor.primary_account.balance_cents, days_late: 5)
  end

  it "puts new requests in the manager's day, and gives a general manager no personal performance" do
    apply_for_card(client)
    as(manager, :get, "portfolio/overview")
    expect(json.dig("work", "applications").sole).to include("client_id" => client.id)
    as(create(:user, :general_manager), :get, "portfolio/overview")
    expect(json["performance"]).to be_nil
  end
end
