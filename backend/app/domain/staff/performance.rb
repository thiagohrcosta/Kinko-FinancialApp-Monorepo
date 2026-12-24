module Staff
  # What each account manager closed in a period, and the portfolio they carry.
  #
  # A contract is a loan the client accepted, or a card approved. It counts for
  # the manager who proposed it, also when a general manager had the last word.
  class Performance
    def initialize(since:, managers: User.where(role: "account_manager"), finances: nil, delinquency: nil)
      @since = since
      @managers = managers.order(:full_name).to_a
      clients = User.clients.where(account_manager_id: @managers.map(&:id))
      @clients = clients.pluck(:account_manager_id, :id).group_by(&:first).transform_values { |pairs| pairs.map(&:last) }
      @finances = finances || ClientFinances.new(clients)
      @delinquency = delinquency || Delinquency.new(clients)
    end

    def rows
      @managers.map { |manager| row(manager) }
    end

    # Closed by anyone, managers who left included.
    def self.totals(since:)
      loans = Loan.where(activated_at: since..)
      cards = CreditApplication.where(status: "approved", decided_at: since..)
      { loans: loans.count, loan_volume_cents: loans.sum(:principal_cents).to_i,
        cards: cards.count, card_volume_cents: cards.sum("card_limit_cents + overdraft_limit_cents").to_i }
    end

    private

    def row(manager)
      ids = @clients.fetch(manager.id, [])
      money = @finances.sum(ids)
      late = ids.filter_map { |id| @delinquency[id] }
      loans = closed_loans.fetch(manager.id, [ 0, 0 ])
      cards = closed_cards.fetch(manager.id, [ 0, 0 ])
      {
        id: manager.id, name: manager.full_name, email: manager.email, access_blocked: manager.access_blocked?,
        clients: ids.size, deposits_cents: money.deposits_cents, credit_cents: money.credit_cents,
        overdue_cents: late.sum(&:amount_cents), overdue_clients: late.size,
        contracts: loans.first + cards.first, loans: loans.first, loan_volume_cents: loans.last,
        cards: cards.first, card_volume_cents: cards.last,
        contacts: contacts.fetch(manager.id, 0), last_contract_at: last_contract.fetch(manager.id, nil)&.iso8601
      }
    end

    def closed_loans
      @closed_loans ||= Loan.where(activated_at: @since..).group(:manager_id)
                            .pluck(:manager_id, Arel.sql("COUNT(*)"), Arel.sql("SUM(principal_cents)::bigint")).to_h { |id, *rest| [ id, rest ] }
    end

    CLOSER = Arel.sql("COALESCE(escalated_by_id, decided_by_id)")

    def closed_cards
      @closed_cards ||= CreditApplication.where(status: "approved", decided_at: @since..).group(CLOSER)
                                         .pluck(CLOSER, Arel.sql("COUNT(*)"), Arel.sql("SUM(card_limit_cents + overdraft_limit_cents)::bigint"))
                                         .to_h { |id, *rest| [ id, rest ] }
    end

    def contacts
      @contacts ||= ClientInteraction.contacts.where(created_at: @since..).group(:author_id).count
    end

    def last_contract
      @last_contract ||= [ Loan.where.not(activated_at: nil).group(:manager_id).maximum(:activated_at),
                           CreditApplication.where(status: "approved").group(CLOSER).maximum(:decided_at) ]
                         .reduce { |a, b| a.merge(b) { |_, x, y| [ x, y ].max } }
    end
  end
end
