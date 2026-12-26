require "rails_helper"

RSpec.describe LedgerEntry, type: :model do
  it "writes the same movement once per account" do
    account = create(:account_record)
    create(:ledger_entry_record, account_record: account, transaction_id: "t1")
    expect { create(:ledger_entry_record, account_record: account, transaction_id: "t1") }.to raise_error(ActiveRecord::RecordNotUnique)
  end
end
