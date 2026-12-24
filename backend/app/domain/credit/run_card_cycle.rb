module Credit
  # Everything the calendar does to one card. Safe to run any number of times a
  # day, and after days of downtime. In order: close, automatic debit, overdue
  # (late fee, block), interest on overdue invoices.
  class RunCardCycle
    def call(card:, today: Date.current)
      card.with_ledger_lock { close(card, today) }
      autopay(card, today) if card.autopay
      card.with_ledger_lock { mark_overdue(card, today) }
      card.with_ledger_lock { accrue_interest(card, today) }
    end

    private

    def close(card, today)
      card.invoices.where(status: "open", closes_on: ..today).order(:due_on).each do |invoice|
        outstanding = invoice.outstanding_cents
        invoice.update!(status: "closed")
        carry_credit(card, invoice, -outstanding, today) if outstanding.negative?
        next invoice.mark_paid! unless outstanding.positive?

        Notifier.call(card.user, "invoice_closed", invoice_id: invoice.public_id, amount_cents: outstanding,
                                                   due_on: invoice.due_on.iso8601)
      end
    end

    # A refund larger than the invoice moves to the next one.
    def carry_credit(card, invoice, cents, today)
      invoice.lines.create!(kind: "carried_out", amount_cents: cents, description: "Credit moved to the next invoice")
      card.invoice_for(0, today: today).lines.create!(kind: "carried_in", amount_cents: cents,
                                                      description: "Credit from the invoice due #{invoice.due_on.strftime('%b %-d')}")
    end

    # All or nothing: when balance plus overdraft don't cover it, nothing is debited.
    def autopay(card, today)
      card.invoices.where(status: "closed", due_on: ..today).order(:due_on).each do |invoice|
        PayInvoice.new.call(invoice: invoice, source: "autopay")
        Notifier.call(card.user, "invoice_autopaid", invoice_id: invoice.public_id)
      rescue Accounts::InsufficientFunds, Accounts::AccountBlocked, NothingToPay
        next
      end
    end

    def mark_overdue(card, today)
      card.invoices.where(status: "closed", due_on: ...today).order(:due_on).each do |invoice|
        outstanding = invoice.outstanding_cents
        fee = Terms.share(outstanding, Terms::LATE_FEE_BPS)
        invoice.update!(status: "overdue")
        add_charge(card, invoice, "late_fee", fee, "Late payment fee (2%)", "late-fee:#{invoice.public_id}") if fee.positive?
        card.block!(CreditCard::OVERDUE) unless card.blocked?
        Notifier.call(card.user, "invoice_overdue", invoice_id: invoice.public_id, amount_cents: outstanding + fee)
      end
    end

    def accrue_interest(card, today)
      card.invoices.where(status: "overdue").order(:due_on).each do |invoice|
        last = CreditInterestAccrual.where(credit_card_invoice: invoice).order(:accrued_on).last
        ((last&.accrued_on || invoice.due_on).next_day..today.yesterday).each do |day|
          last = accrue_day(card, invoice, day, last)
        end
      end
    end

    # Simple interest: only on what was bought and not paid, never on the late
    # fee or on earlier interest.
    def accrue_day(card, invoice, day, last)
      cutoff = (day + 1).beginning_of_day
      base = [ invoice.principal_cents(before: cutoff), invoice.outstanding_cents(before: cutoff) ].min.clamp(0..)
      cents, remainder = Terms.daily_interest(base, last&.remainder.to_i)
      if cents.positive?
        add_charge(card, invoice, "interest", cents, "Interest for #{day.strftime('%b %-d')}",
                   "invoice-interest:#{invoice.public_id}:#{day}")
      end
      CreditInterestAccrual.create!(credit_card_invoice: invoice, accrued_on: day, base_cents: base,
                                    rate_bps: Terms::MONTHLY_RATE_BPS, interest_cents: cents, remainder: remainder)
    end

    def add_charge(card, invoice, kind, cents, description, transaction_id)
      Ledger.charge!(card.ledger_account, cents, transaction_id: transaction_id, description: description)
      invoice.lines.create!(kind: kind, amount_cents: cents, description: description)
    end
  end
end
