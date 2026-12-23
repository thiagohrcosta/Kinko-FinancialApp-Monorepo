module Payments
  class CreatePaymentIntent
    def call(account_uuid:, amount_cents:)
      intent = Stripe::PaymentIntent.create(
        amount: amount_cents,
        currency: Accounts::Money::DEFAULT_CURRENCY.downcase,
        # Stripe no longer accepts payment_method_types: the methods offered come from
        # the Dashboard settings, and the web PaymentElement renders whichever are enabled.
        automatic_payment_methods: { enabled: true },
        metadata: {
          account_uuid: account_uuid
        }
      )

      {
        payment_intent_id: intent.id,
        client_secret: intent.client_secret
      }
    end
  end
end
