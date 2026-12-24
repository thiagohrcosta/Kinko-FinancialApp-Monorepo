module Api
  module V1
    module Admin
      # Customers with credit: what they owe, and their limits.
      class CreditCardsController < ApplicationController
        include AdminAuthenticatable

        def index
          cards = CreditCard.includes(:ledger_account, checking_account: :user).order(created_at: :desc).limit(100)
          render json: { data: cards.map { |card| card_json(card) } }
        end

        # PATCH /api/v1/admin/credit_cards/:id { card_limit_cents, overdraft_limit_cents, reason }
        def update
          card = CreditCard.find_by!(public_id: params[:id])
          ::Credit::Applications.new.change_limits(
            card: card, admin: current_user, card_limit_cents: params.require(:card_limit_cents),
            overdraft_limit_cents: params.require(:overdraft_limit_cents), reason: params.require(:reason)
          )
          render json: card_json(card.reload)
        end

        private

        def card_json(card)
          checking = card.checking_account
          { id: card.public_id, customer_name: card.user.display_name, status: card.status, account_status: checking.status,
            limit_cents: card.limit_cents, debt_cents: card.debt_cents, available_cents: card.available_cents,
            overdraft_limit_cents: checking.overdraft_limit_cents, balance_cents: checking.balance_cents,
            overdue_cents: card.invoices.where(status: "overdue").sum(&:outstanding_cents),
            allowed_limits_cents: ::Credit::Terms::CARD_LIMITS }
        end
      end
    end
  end
end
