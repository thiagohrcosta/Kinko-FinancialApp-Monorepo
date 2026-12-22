require "rails_helper"

# Real concurrent transactions need real commits, so this file opts out of
# transactional tests and cleans up after itself.
RSpec.describe "Concurrent payouts", type: :model do
  self.use_transactional_tests = false

  let!(:merchant) { create(:user, :business) }
  let!(:seller) { create(:user) }
  let(:users) { [ merchant, seller ] }

  after do
    account_ids = users.flat_map { |u| u.accounts.ids }
    Payout.where(merchant_account_id: account_ids).delete_all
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

  def payout(key, amount_cents: 30_00)
    Payments::CreatePayout.new.call(merchant: User.find(merchant.id), amount_cents: amount_cents, description: "Sale",
                                    destination_account_uuid: seller.primary_account.uuid, idempotency_key: key)
  end

  it "pays once when retries with the same key race" do
    fund(merchant, 100_00)

    results = race(4) { payout("same") }

    expect(results.map { |r| r.payout.id }.uniq.size).to eq(1)
    expect(results.count(&:created)).to eq(1)
    expect(balance_of(seller)).to eq(30_00)
    expect(balance_of(merchant)).to eq(70_00)
  end

  it "never spends more than the balance, nor deadlocks, when different payouts race" do
    fund(merchant, 70_00)

    results = race(4) do |i|
      payout("key-#{i}")
      :paid
    rescue Payments::InsufficientFunds
      :refused
    end

    expect(results).to contain_exactly(:paid, :paid, :refused, :refused)
    expect(balance_of(merchant)).to eq(10_00)
    expect(balance_of(seller)).to eq(60_00)
  end
end
