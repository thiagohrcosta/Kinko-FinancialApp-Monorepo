module Api
  module V1
    # The customer's own card and overdraft.
    class CreditCardsController < ApplicationController
      include Authenticatable
      include GatewayErrorRendering

      # GET /api/v1/credit_card
      def show
        render json: overview
      end

      # POST /api/v1/credit_card/application { due_day }
      def apply
        application = Credit::Applications.new.apply(user: current_user, due_day: params.require(:due_day))
        render json: application.as_customer_json, status: :created
      end

      # PATCH /api/v1/credit_card { autopay?, due_day? }
      def update
        card = find_card
        if params.key?(:autopay)
          raise Payments::InvalidParams.new("autopay must be true or false", param: "autopay") unless [ true, false ].include?(params[:autopay])

          card.update!(autopay: params[:autopay])
        end
        Credit::ChangeDueDay.new.call(card: card, due_day: params[:due_day]) if params.key?(:due_day)
        render json: overview
      end

      # GET /api/v1/credit_card/invoices
      def invoices
        invoices = find_card.invoices.includes(:lines, :payments).order(due_on: :desc)
        render json: { data: invoices.map { |invoice| invoice_json(invoice) } }
      end

      # GET /api/v1/credit_card/invoices/:id
      def invoice
        render json: invoice_json(find_invoice).merge(lines: lines_json(find_invoice), payments: payments_json(find_invoice))
      end

      # POST /api/v1/credit_card/invoices/:id/pay { amount_cents? }, Idempotency-Key recommended
      def pay_invoice
        invoice = find_invoice
        Credit::PayInvoice.new.call(invoice: invoice, amount_cents: params[:amount_cents],
                                    idempotency_key: request.headers["Idempotency-Key"])
        render json: invoice_json(invoice.reload)
      rescue Accounts::InsufficientFunds
        raise Payments::InsufficientFunds
      end

      private

      def find_card
        current_user.credit_card || raise(Credit::NoCreditCard)
      end

      def find_invoice
        find_card.invoices.find_by!(public_id: params[:id])
      end

      def overview
        account = current_user.primary_account
        card = account.credit_card
        {
          terms: Credit::Terms.as_json,
          application: current_user.credit_applications.order(:id).last&.as_customer_json,
          overdraft: overdraft_json(account),
          card: card && card_json(card)
        }
      end

      def card_json(card)
        current = card.invoices.where(status: "open").order(:due_on).first
        {
          id: card.public_id, status: card.usable? ? "active" : "blocked", limit_cents: card.limit_cents,
          used_cents: [ card.debt_cents, 0 ].max, available_cents: card.available_cents,
          due_day: card.due_day, autopay: card.autopay,
          current_invoice: current && invoice_json(current),
          due_invoices: card.invoices.where(status: %w[closed overdue]).order(:due_on).map { |i| invoice_json(i) }
        }
      end

      def overdraft_json(account)
        balance = account.balance_cents
        since = Credit::BalanceHistory.new(account).negative_since(Date.current) if balance.negative?
        {
          account_status: account.status, balance_cents: balance, limit_cents: account.overdraft_limit_cents,
          used_cents: [ -balance, 0 ].max,
          available_cents: account.blocked? ? 0 : [ balance + account.overdraft_limit_cents, 0 ].max,
          negative_since: since&.iso8601,
          interest_starts_on: since && (since + Credit::Terms::OVERDRAFT_FREE_DAYS).iso8601,
          blocks_on: since && (since + Credit::Terms::BLOCK_AFTER_DAYS).iso8601
        }
      end

      def invoice_json(invoice)
        lines = invoice.lines.to_a
        total = lines.sum(&:signed_cents)
        paid = invoice.payments.sum(&:amount_cents)
        {
          id: invoice.public_id, status: invoice.status, closes_on: invoice.closes_on.iso8601, due_on: invoice.due_on.iso8601,
          total_cents: total, paid_cents: paid, outstanding_cents: total - paid,
          charges_cents: lines.select { |l| CreditCardInvoiceLine::CHARGES.include?(l.kind) }.sum(&:amount_cents),
          paid_at: invoice.paid_at&.iso8601
        }
      end

      def lines_json(invoice)
        invoice.lines.includes(:credit_card_purchase).map do |line|
          { id: line.id, kind: line.kind, description: line.description, amount_cents: line.signed_cents,
            installment_number: line.installment_number,
            installments: (line.credit_card_purchase.installments if line.kind == "installment"),
            created_at: line.created_at.iso8601 }
        end
      end

      def payments_json(invoice)
        invoice.payments.map { |p| { id: p.id, amount_cents: p.amount_cents, source: p.source, created_at: p.created_at.iso8601 } }
      end
    end
  end
end
