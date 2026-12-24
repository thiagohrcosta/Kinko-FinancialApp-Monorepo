module StaffHelpers
  # An offer accepted by the client: the money is in their account.
  def lend(client, cents, months: 12, kind: "personal", manager: client.account_manager || create(:user, :account_manager), autopay: false, on: Date.current)
    ensure_revenue_account
    terms = Credit::LoanTerms.parse!(kind: kind, amount_cents: cents, months: months)
    loan = client.primary_account.loans.create!(**terms, purpose: "Kitchen", manager: manager, status: "offered", offer_expires_at: 1.week.from_now)
    Credit::Loans.new.accept(loan: loan, autopay: autopay, today: on)
  end

  def apply_for_card(client) = Credit::Applications.new.apply(user: client, due_day: 10)

  def as(user, verb, path, **params)
    if verb == :get
      get "/api/v1/#{path}", params: params, headers: jwt_headers(user)
    else
      public_send(verb, "/api/v1/#{path}", params: params, headers: jwt_headers(user), as: :json)
    end
    response
  end
end

RSpec.configure { |config| config.include StaffHelpers }
