# A small bank to try the staff workspaces with: one general manager, three
# account managers and a year of clients, loans, cards and late payments. Every
# movement goes through the same services the app uses. Runs once.
require "active_support/testing/time_helpers"

module StaffDemo
  extend ActiveSupport::Testing::TimeHelpers

  PASSWORD = "password123".freeze
  # name, monthly income (dollars), months as a client, business
  CLIENTS = [
    [ "Olivia Bennett", 6_200, 11 ], [ "Liam Carter", 3_100, 10 ], [ "Emma Diaz", 4_800, 9 ], [ "Noah Evans", 2_400, 9 ],
    [ "Harbor Books LLC", 14_500, 11, "Retail" ], [ "Ava Foster", 5_400, 8 ], [ "Mason Grant", 2_900, 7 ], [ "Pine Street Cafe", 9_800, 8, "Food & Beverage" ],
    [ "Sophia Hughes", 7_600, 6 ], [ "Lucas Irwin", 3_300, 5 ], [ "Mia Jensen", 4_100, 4 ], [ "Ethan Kim", 2_700, 3 ],
    [ "Northside Garage", 11_200, 6, "Automotive" ], [ "Chloe Lopez", 3_900, 2 ], [ "Henry Moore", 5_100, 1 ]
  ].freeze

  module_function

  def user(email, name, role: "customer", sector: nil)
    User.create!(email: email, full_name: name, role: role, user_type: sector ? "business" : "individual", business_name: (name if sector),
                 business_sector: sector, document_number: "DEMO", phone_number: "(212) 555-0100", address_street: "Broadway", address_number: "1500",
                 address_neighborhood: "Midtown", address_city: "New York", address_state: "NY", address_zip_code: "10036",
                 password: PASSWORD, password_confirmation: PASSWORD)
  end

  def deposit(client, dollars, key)
    Payments::DepositService.new(account_repository: AccountRepository)
                            .call(account_uuid: client.primary_account.uuid, amount_cents: dollars * 100, reference: "demo_#{client.id}_#{key}")
  end

  def spend(client, store, dollars)
    Transfers::TransferService.new(account_repository: AccountRepository)
                              .call(from_uuid: client.primary_account.uuid, to_uuid: store.primary_account.uuid, money: Accounts::Money.new(dollars * 100), description: "Purchase")
  end

  def lend(client, manager, dollars, months, purpose, general:, kind: "personal", autopay: true)
    loan = Credit::Loans.new.offer(manager: manager, client: client, kind: kind, amount_cents: dollars * 100, months: months, purpose: purpose)
    Credit::Loans.new.approve(loan: loan, staff: general) if loan.pending_approval?
    Credit::Loans.new.accept(loan: loan, autopay: autopay)
  end

  def card(client, manager, card, overdraft, general:)
    application = Credit::Applications.new.apply(user: client, due_day: 10)
    [ manager, general ].each do |staff|
      next unless application.reload.pending?

      Credit::ManagerDecisions.new.approve_application(application: application, staff: staff, card_limit_cents: card * 100, overdraft_limit_cents: overdraft * 100)
    end
  end

  def run
    today = Date.current
    general = user("general.manager@kinko.com", "Grace Morgan", role: "general_manager")
    ana, bruno, carla = [ [ "ana.manager", "Ana Whitman" ], [ "bruno.manager", "Bruno Castle" ], [ "carla.manager", "Carla Stone" ] ]
                        .map { |email, name| user("#{email}@kinko.com", name, role: "account_manager") }
    store = User.find_by!(email: "partner001@kinko-partners.com")
    clients = {}

    11.downto(0) do |ago|
      travel_to((today << ago).beginning_of_month.to_time(:utc) + 9.hours) do
        CLIENTS.each_with_index do |(name, income, since, sector), index|
          if since == ago
            clients[name] = user("#{name.parameterize}@example.com", name, sector: sector)
            Staff::Team.new.assign(client_ids: [ clients[name].id ], manager: [ ana, bruno, ana, carla, bruno ][index % 5], by: general) if index < 13
          end
          client = clients[name] or next
          deposit(client, income, ago)
          spend(client, store, income * (62 + index * 2) / 100)
        end
        CreditDailyJob.perform_now
        contracts(ago, clients, ana, bruno, carla, general)
      end
    end

    CreditDailyJob.perform_now
    open_work(clients, ana, general)
  end

  # Months ago => what was signed then.
  def contracts(ago, clients, ana, bruno, carla, general)
    case ago
    when 7 then lend(clients["Harbor Books LLC"], bruno, 18_000, 36, "New shelving and stock", general: general, kind: "financing")
    when 5 then lend(clients["Emma Diaz"], ana, 3_000, 18, "Dental treatment", general: general)
    when 4 then lend(clients["Noah Evans"], carla, 2_500, 12, "Moving costs", general: general, autopay: false)
    when 3 then card(clients["Olivia Bennett"], ana, 5_000, 2_000, general: general)
    when 2 then lend(clients["Mason Grant"], bruno, 1_800, 10, "Car repair", general: general, autopay: false)
    when 1 then lend(clients["Northside Garage"], bruno, 9_000, 24, "Vehicle lift", general: general, kind: "financing")
    when 0
      lend(clients["Sophia Hughes"], ana, 4_000, 12, "Kitchen renovation", general: general)
      card(clients["Ava Foster"], ana, 4_000, 1_000, general: general)
    end
  end

  # Something for each queue on the day the demo is opened.
  def open_work(clients, ana, general)
    Credit::Loans.new.request(client: clients["Emma Diaz"], kind: "personal", amount_cents: 1_200_00, months: 12, purpose: "Laptop")
    Credit::Loans.new.offer(manager: ana, client: clients["Olivia Bennett"], kind: "financing", amount_cents: 24_000_00, months: 48, purpose: "Used car")
    Credit::Applications.new.apply(user: clients["Mia Jensen"], due_day: 15)
    Staff::AccessControl.new.request_block(client: clients["Lucas Irwin"], by: User.find_by!(email: "bruno.manager@kinko.com"), reason: "Client reported a stolen phone")
    late = clients["Noah Evans"]
    late.client_interactions.create!(author: late.account_manager, kind: "collection", body: "Lost a contract at work. Will pay part of it.",
                                     follow_up_on: Date.current, promised_cents: 300_00)
    clients["Emma Diaz"].client_interactions.create!(author: ana, kind: "call", body: "Asked about a better rate for a car.", follow_up_on: Date.current)
  end
end

StaffDemo.run unless User.exists?(role: "general_manager")
puts "Staff demo: general.manager@kinko.com, ana.manager@kinko.com, bruno.manager@kinko.com and carla.manager@kinko.com (password123)."
