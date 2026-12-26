require "rails_helper"

# What must keep working when something around the money fails.
RSpec.describe "Failures around a movement", type: :model do
  let(:user) { create(:user) }

  it "never fails a deposit because its notification failed" do
    allow(ActionCable.server).to receive(:broadcast).and_raise("redis is down")
    deposit(user, 10_00)
    Credit::Notifier.call(user, "anything")
    expect(balance_of(user)).to eq(10_00)
  end

  it "runs the credit cycle of everyone else when one customer's fails, and reports it" do
    ensure_revenue_account
    broken, fine = create_list(:user, 2).map { |u| lend(u, 1_000_00, autopay: true, on: 1.month.ago.to_date) }
    allow_any_instance_of(Credit::RunLoanCycle).to receive(:call).and_wrap_original do |original, loan:, today:|
      raise "broken" if loan == broken

      original.call(loan: loan, today: today)
    end
    expect { CreditDailyJob.perform_now }.to raise_error(/Loan #{broken.id}/)
    expect(fine.reload.installments.first).to be_paid
  end

  it "tells a blocked payer why the payment was refused" do
    charge = create(:payment_request)
    fund(user, 100_00)
    user.primary_account.block!("debt")
    expect { Payments::PayPaymentRequest.new.call(code: charge.code, payer: user) }.to raise_error(Payments::AccountBlocked)
    expect(charge.reload).to be_pending
  end

  it "refuses a redirect that isn't a URL" do
    expect(Payments::RedirectUrl.valid?("https://exa mple.com")).to be(false)
  end

  it "always has a message to return" do
    expect(Payments::NotPayable.new.message).to eq("Payment error")
  end
end
