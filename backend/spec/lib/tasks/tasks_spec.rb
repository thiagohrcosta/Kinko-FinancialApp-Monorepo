require "rails_helper"
require "rake"

RSpec.describe "Rake tasks" do
  before { Rails.application.load_tasks unless Rake::Task.task_defined?("admin:promote") }

  let(:manager) { create(:user, :account_manager) }
  let!(:client) { create(:user, account_manager: manager) }

  def run(task, **args) = Rake::Task[task].execute(Rake::TaskArguments.new(args.keys, args.values))

  it "releases the clients of an account manager who becomes an admin" do
    expect { run("admin:promote", email: manager.email) }.to output(/is now an admin/).to_stdout
    expect(manager.reload.role).to eq("admin")
    expect(client.reload.account_manager_id).to be_nil
  end

  it "gives and takes staff roles, and releases the clients" do
    expect { run("staff:promote", email: client.email, role: "account_manager") }.to output(/is now account manager/).to_stdout
    expect(client.reload).to have_attributes(role: "account_manager", account_manager_id: nil)
    expect { run("staff:promote", email: manager.email, role: "general_manager") }.to output(/is now general manager/).to_stdout
    other = create(:user, account_manager: client)
    expect { run("staff:demote", email: client.email) }.to output(/is now a customer/).to_stdout
    expect([ client.reload.role, other.reload.account_manager_id ]).to eq([ "customer", nil ])
  end

  it "refuses any other role" do
    expect { run("staff:promote", email: client.email, role: "admin") }.to raise_error(SystemExit).and output(/role must be/).to_stderr
    expect(client.reload.role).to eq("customer")
  end

  it "runs the credit calendar" do
    expect { run("credit:daily") }.to output(/Credit cycle finished/).to_stdout
  end

  it "corrects old deposits only when asked to" do
    correction = instance_double(Payments::CorrectDepositLegs)
    allow(Payments::CorrectDepositLegs).to receive(:new).and_return(correction)
    allow(correction).to receive(:call) { |apply:| Struct.new(:legs, :amount_cents).new(apply ? 2 : 3, 70_00) }
    expect { run("ledger:correct_deposit_legs") }.to output(/Dry run: 3 deposit legs/).to_stdout
    stub_const("ENV", ENV.to_h.merge("APPLY" => "1"))
    expect { run("ledger:correct_deposit_legs") }.to output(/Corrected 2 deposit legs \(70\.00/).to_stdout
  end
end
