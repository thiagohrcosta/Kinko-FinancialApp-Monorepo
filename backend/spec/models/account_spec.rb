require "rails_helper"

RSpec.describe Account, type: :model do
  it "derives the balance from its entries" do
    account = create(:account_record)
    create(:ledger_entry_record, account_record: account, amount_cents: 100_00)
    create(:ledger_entry_record, account_record: account, amount_cents: 30_00, entry_type: "debit")
    expect(account.balance_cents).to eq(70_00)
  end

  it "can't be deleted once money moved" do
    account = create(:account_record)
    create(:ledger_entry_record, account_record: account)
    expect { account.destroy! }.to raise_error(ActiveRecord::DeleteRestrictionError)
  end

  it "says what is missing when the revenue account doesn't exist" do
    allow(described_class).to receive(:find_by).with(kind: "revenue").and_return(nil)
    expect { described_class.revenue }.to raise_error(Account::RevenueAccountMissing, /db:seed/)
  end
end
