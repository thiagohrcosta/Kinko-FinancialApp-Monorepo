module Staff
  # Endpoints for Kinko's employees (not part of the merchant API).
  class StaffError < Payments::PaymentError; end

  class NotAllowed < StaffError
    self.code = "not_allowed"
    self.type = "permission_error"
    self.http_status = :forbidden
    def self.default_message = "Your role can't do this"
  end

  class ProtectedUser < StaffError
    self.code = "protected_user"
    self.type = "permission_error"
    self.http_status = :forbidden
    def self.default_message = "This user's access can't be changed here"
  end

  class AccessAlreadyBlocked < StaffError
    self.code = "access_already_blocked"
    self.http_status = :conflict
    def self.default_message = "This login is already blocked"
  end

  class AccessNotBlocked < StaffError
    self.code = "access_not_blocked"
    self.http_status = :conflict
    def self.default_message = "This login is not blocked"
  end

  class BlockRequestExists < StaffError
    self.code = "block_request_exists"
    self.http_status = :conflict
    def self.default_message = "There is already a block request waiting for a decision"
  end

  class RequestAlreadyDecided < StaffError
    self.code = "request_already_decided"
    self.http_status = :conflict
    def self.default_message = "This request has already been decided"
  end

  class NotACustomer < StaffError
    self.code = "not_a_customer"
    def self.default_message = "Only a customer can be made an account manager"
  end
end
