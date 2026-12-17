require "rails_helper"

# Real concurrent transactions need real commits, so this file opts out of
# transactional tests and cleans up after itself.
RSpec.describe "Concurrent refunds", type: :model do
  self.use_transactional_tests = false

  let!(:merchant) { create(:user, :business) }
  let!(:payer) { create(:user) }
  let(:users) { [ merchant, payer ] }

  after do
    account_ids = users.flat_map { |u| u.accounts.ids }
    Refund.joins(:payment_request).where(payment_requests: { merchant_account_id: account_ids }).delete_all
    PaymentRequest.where(merchant_account_id: account_ids).delete_all
    LedgerEntry.where(account_id: account_ids).delete_all
    Account.where(id: account_ids).delete_all
    User.where(id: users.map(&:id)).delete_all
  end

  def race(count)
    barrier = Concurrent::CyclicBarrier.new(count)
    Array.new(count) do |i|
      Thread.new do
        ActiveRecord::Base.connection_pool.with_connection do
          barrier.wait
          yield(i)
        end
      end
    end.map(&:value)
  end

  it "never refunds more than was paid when refunds race" do
    charge = create(:payment_request, merchant: merchant, amount_cents: 50_00)
    fund(payer, 50_00)
    Payments::PayPaymentRequest.new.call(code: charge.code, payer: payer)

    results = race(3) do
      Payments::CreateRefund.new.call(payment_request: PaymentRequest.find(charge.id), amount_cents: 30_00)
      :refunded
    rescue Payments::RefundExceedsAmount
      :refused
    end

    expect(results).to contain_exactly(:refunded, :refused, :refused)
    expect(charge.reload.amount_refunded_cents).to eq(30_00)
    expect(balance_of(payer)).to eq(30_00)
    expect(balance_of(merchant)).to eq(20_00)
  end
end
