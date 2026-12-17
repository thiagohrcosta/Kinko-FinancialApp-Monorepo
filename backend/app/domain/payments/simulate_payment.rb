module Payments
  # Marks a TEST MODE charge as paid, as if a Kinko user had paid it, so a
  # merchant can exercise its whole integration (redirect, webhook, refund)
  # without moving real balance. Never writes ledger entries. Live charges
  # are refused. Simulating a charge that is already paid is a no-op.
  class SimulatePayment
    def call(payment_request:)
      expired = false

      PaymentRequest.transaction do
        payment_request.lock!
        raise LiveModeCharge if payment_request.livemode
        next if payment_request.paid?
        raise Canceled if payment_request.canceled?
        raise Expired if payment_request.expired?

        if payment_request.expired_now?
          payment_request.expire!
          expired = true
          next
        end

        payment_request.update!(status: "paid", paid_at: Time.current)
        payment_request.notify_merchant("payment_request.paid")
      end

      raise Expired if expired

      payment_request
    end
  end
end
