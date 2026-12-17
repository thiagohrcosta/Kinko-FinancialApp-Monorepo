module Payments
  class CancelPaymentRequest
    def call(payment_request:)
      PaymentRequest.transaction do
        payment_request.lock!
        raise NotCancelable unless payment_request.pending? && !payment_request.expired_now?

        payment_request.update!(status: "canceled", canceled_at: Time.current)
        payment_request.notify_merchant("payment_request.canceled")
      end
      payment_request
    end
  end
end
