module Credit
  # Applies from the next invoice. The current one, and any already closed,
  # keep the date the customer was told.
  class ChangeDueDay
    def call(card:, due_day:)
      card.with_ledger_lock do
        card.update!(due_day: due_day)
        card.invoices.where(status: "open").order(:due_on).offset(1).each do |invoice|
          due_on = card.on_due_day(invoice.due_on)
          invoice.update!(due_on: due_on, closes_on: due_on - Terms::CLOSES_DAYS_BEFORE_DUE)
        end
      end
      card
    end
  end
end
