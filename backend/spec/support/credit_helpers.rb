module CreditHelpers
  # The seeds create it on a fresh database (as in CI); a bare test database has none.
  def ensure_revenue_account
    Account.find_by(kind: "revenue") || create(:account_record, kind: "revenue")
  end

  def give_credit(user, card: 10_000_00, overdraft: 0, due_day: 10, autopay: false)
    ensure_revenue_account
    user.primary_account.update!(overdraft_limit_cents: overdraft)
    CreditCard.create!(checking_account: user.primary_account, due_day: due_day, limit_cents: card, autopay: autopay,
                       ledger_account: create(:account_record, user: user, kind: "credit_card"))
  end

  # A purchase through the whole authorization flow.
  def buy_with_card(user, cents, installments: 1, merchant: create(:user, :business), interest_free: true)
    charge = create(:payment_request, merchant: merchant, amount_cents: cents, max_installments: 12,
                                      interest_free_installments: interest_free)
    authorize_card(user, charge, installments)
    charge.reload
  end

  def authorize_card(user, charge, installments = 1)
    authorization = Credit::RequestCardAuthorization.new.call(payment_request: charge, installments: installments,
                                                              account_uuid: user.primary_account.uuid)
    Credit::VerifyAuthorizationCode.new.call(authorization: authorization, code: authorization.code)
    Credit::DecideAuthorization.new.approve(authorization: authorization)
  end

  # Money in, through the same door every deposit uses.
  def deposit(user, cents)
    system = Account.find_by(uuid: ENV.fetch("SYSTEM_ACCOUNT_UUID")) ||
             create(:account_record, uuid: ENV.fetch("SYSTEM_ACCOUNT_UUID"), kind: "system")
    system && Payments::DepositService.new(account_repository: AccountRepository)
                                      .call(account_uuid: user.primary_account.uuid, amount_cents: cents, reference: "pi_#{SecureRandom.hex(6)}")
  end

  def spend(user, cents, to: create(:user))
    Transfers::TransferService.new(account_repository: AccountRepository)
                              .call(from_uuid: user.primary_account.uuid, to_uuid: to.primary_account.uuid, money: Accounts::Money.new(cents))
  end

  def run_day(date)
    travel_to(date.to_time(:utc) + 1.hour) { CreditDailyJob.perform_now }
  end

  def run_days(range) = range.each { |date| run_day(date) }

  def ledger_sum
    LedgerEntry.sum("CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END").to_i
  end

  # Double entry, and the invoices explain the card's debt to the cent.
  def expect_books_to_balance(card = nil)
    legs = LedgerEntry.where.not(transaction_id: nil).group(:transaction_id)
    expect(legs.count.values.uniq - [ 2 ]).to be_empty
    expect(legs.sum("CASE WHEN entry_type = 'credit' THEN amount_cents ELSE -amount_cents END").values.map(&:to_i).uniq - [ 0 ]).to be_empty
    expect(card.invoices.reload.sum(&:outstanding_cents)).to eq(card.debt_cents) if card
  end
end

RSpec.configure { |config| config.include CreditHelpers }
