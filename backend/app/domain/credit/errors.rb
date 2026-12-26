module Credit
  class NoCreditCard < Payments::PaymentError
    self.code = "no_credit_card"
    self.type = "payment_error"
    def self.default_message = "This account doesn't have a Kinko credit card. Choose another payment method."
  end

  class CardUnavailable < Payments::PaymentError
    self.code = "card_unavailable"
    self.type = "payment_error"
    def self.default_message = "This Kinko credit card can't be used right now"
  end

  class CardNotAccepted < Payments::PaymentError
    self.code = "card_not_accepted"
    self.type = "payment_error"
    def self.default_message = "This store doesn't accept the Kinko credit card for this charge"
  end

  class InvalidInstallments < Payments::PaymentError
    self.code = "invalid_installments"
    def self.default_message = "This number of installments is not available for this charge"
  end

  class CreditLimitExceeded < Payments::PaymentError
    self.code = "credit_limit_exceeded"
    self.type = "payment_error"
    def self.default_message = "The purchase is larger than the available card limit"
  end

  class AuthorizationNotPending < Payments::PaymentError
    self.code = "authorization_not_pending"
    self.http_status = :conflict
    def self.default_message = "This authorization is not waiting for this step"
  end

  class AuthorizationExpired < Payments::PaymentError
    self.code = "authorization_expired"
    def self.default_message = "This authorization expired. Start the payment again."
  end

  class InvalidAuthorizationCode < Payments::PaymentError
    self.code = "invalid_authorization_code"
    def self.default_message = "The code is not correct"
  end

  class TooManyAuthorizations < Payments::PaymentError
    self.code = "too_many_attempts"
    self.type = "rate_limit_error"
    self.http_status = :too_many_requests
    def self.default_message = "Too many attempts. Wait a few minutes and try again."
  end

  # Customer and admin endpoints (not part of the merchant API).
  class CreditError < Payments::PaymentError; end

  class AlreadyApplied < CreditError
    self.code = "credit_application_exists"
    self.http_status = :conflict
    def self.default_message = "There is already an application waiting for a decision"
  end

  class AlreadyHasCard < CreditError
    self.code = "credit_card_exists"
    self.http_status = :conflict
    def self.default_message = "This customer already has a Kinko credit card"
  end

  class AlreadyDecided < CreditError
    self.code = "application_already_decided"
    self.http_status = :conflict
    def self.default_message = "This application has already been decided"
  end

  class OwnApplication < CreditError
    self.code = "own_application"
    self.http_status = :forbidden
    def self.default_message = "Admins can't decide on their own credit"
  end

  class NothingToPay < CreditError
    self.code = "nothing_to_pay"
    def self.default_message = "This invoice has nothing left to pay"
  end

  class LoanNotOpen < CreditError
    self.code = "loan_not_open"
    self.http_status = :conflict
    def self.default_message = "This loan is not waiting for this step"
  end

  class LoanOfferExpired < CreditError
    self.code = "loan_offer_expired"
    def self.default_message = "This offer expired. Ask for a new one."
  end

  class LoanProposalExists < CreditError
    self.code = "loan_proposal_exists"
    self.http_status = :conflict
    def self.default_message = "There is already a loan request or offer waiting for an answer"
  end

  class LoanAmountChanged < CreditError
    self.code = "loan_amount_changed"
    self.http_status = :conflict
    def self.default_message = "The amount changed since you opened this page. Check it and confirm again."
  end

  class PayEarlierInstallmentFirst < CreditError
    self.code = "earlier_installment_unpaid"
    def self.default_message = "Pay the earlier installments first"
  end

  class AlreadyEscalated < CreditError
    self.code = "already_escalated"
    self.http_status = :conflict
    def self.default_message = "This request is waiting for a general manager"
  end

  class AboveAuthority < CreditError
    self.code = "above_authority"
    self.http_status = :forbidden
    def self.default_message = "This takes the client above your authority. A general manager has to do it."
  end

  class PaymentExceedsInvoice < CreditError
    self.code = "payment_exceeds_invoice"
    def self.default_message = "The payment is larger than what is left to pay on this invoice"
  end
end
