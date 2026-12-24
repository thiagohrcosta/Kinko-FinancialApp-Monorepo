module Payments
  # Every gateway error carries a stable machine-readable `code`, an error
  # `type` and the HTTP status it maps to. Integrators match on `code`, never
  # on the English message. See GatewayErrorRendering for the JSON shape.
  class PaymentError < StandardError
    class_attribute :code, default: "payment_error"
    class_attribute :type, default: "invalid_request_error"
    class_attribute :http_status, default: :unprocessable_content

    attr_reader :param

    def initialize(msg = nil, param: nil)
      @param = param
      super(msg || self.class.default_message)
    end

    def self.default_message
      "Payment error"
    end
  end

  class NotPayable < PaymentError
    self.code = "not_payable"
    self.type = "payment_error"
  end

  # Invalid input from the merchant (message is safe to return).
  class InvalidParams < PaymentError
    self.code = "parameter_invalid"
  end

  class AlreadyPaid < NotPayable
    self.code = "already_paid"
    self.http_status = :conflict
    def self.default_message = "Payment request already paid"
  end

  class Expired < NotPayable
    self.code = "expired"
    def self.default_message = "Payment request expired"
  end

  class Canceled < NotPayable
    self.code = "canceled"
    def self.default_message = "Payment request canceled"
  end

  class OwnPaymentRequest < NotPayable
    self.code = "own_payment_request"
    def self.default_message = "Cannot pay your own payment request"
  end

  # A test mode charge can only be paid with a simulation, never with balance.
  class TestModeCharge < NotPayable
    self.code = "test_mode_charge"
    def self.default_message = "This is a test mode charge: it can only be paid with a simulated payment"
  end

  class LiveModeCharge < PaymentError
    self.code = "live_mode_charge"
    def self.default_message = "Only test mode charges can be simulated"
  end

  class InsufficientFunds < PaymentError
    self.code = "insufficient_funds"
    self.type = "payment_error"
    def self.default_message = "Insufficient funds"
  end

  class AccountBlocked < PaymentError
    self.code = "account_blocked"
    self.type = "payment_error"
    def self.default_message = "This account is blocked until its debt is paid"
  end

  class IdempotencyConflict < PaymentError
    self.code = "idempotency_conflict"
    self.type = "idempotency_error"
    self.http_status = :conflict
    def self.default_message = "Idempotency-Key was already used with different parameters"
  end

  class NotCancelable < PaymentError
    self.code = "not_cancelable"
    def self.default_message = "Only pending payment requests can be canceled"
  end

  class NotRefundable < PaymentError
    self.code = "not_refundable"
    def self.default_message = "Only paid payment requests can be refunded"
  end

  class RefundExceedsAmount < PaymentError
    self.code = "refund_exceeds_amount"
    def self.default_message = "The refund is larger than the amount left to refund"
  end

  # The merchant's balance can't cover the refund.
  class RefundInsufficientFunds < PaymentError
    self.code = "insufficient_funds_for_refund"
    self.type = "payment_error"
    def self.default_message = "Your balance is too low to refund this amount"
  end

  # The destination of a payout doesn't exist.
  class AccountNotFound < PaymentError
    self.code = "account_not_found"
    self.http_status = :not_found
    def self.default_message = "Destination account not found"
  end

  class SameAccount < PaymentError
    self.code = "same_account"
    def self.default_message = "The destination must be a different account"
  end
end
