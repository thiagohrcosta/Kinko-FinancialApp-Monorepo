require "ipaddr"
require "resolv"

# The URL where Kinko notifies a merchant about its payment requests.
# One endpoint per merchant.
#
# The signing secret is returned in plain text only when the endpoint is
# created and when it is rotated; every other response shows it masked.
class WebhookEndpoint < ApplicationRecord
  SECRET_PREFIX = "kinko_whsec_".freeze
  ROTATION_GRACE = 24.hours

  # Never the target of a webhook (SSRF): the server's own network, cloud
  # metadata (169.254.169.254), CGNAT, multicast, reserved, IPv4-compatible
  # IPv6 (::a.b.c.d) and NAT64 ranges.
  BLOCKED_RANGES = %w[
    0.0.0.0/8 100.64.0.0/10 192.0.0.0/24 198.18.0.0/15 224.0.0.0/4 240.0.0.0/4
    ::/96 64:ff9b::/96 ff00::/8
  ].map { |cidr| IPAddr.new(cidr) }.freeze

  belongs_to :user
  has_many :deliveries, class_name: "WebhookDelivery", dependent: :destroy

  validates :url, presence: true, length: { maximum: 500 }
  validate :url_must_be_safe

  before_validation :assign_secret, on: :create

  # Starts signing with a new secret. The previous one keeps signing too
  # (a second v1 in Kinko-Signature) for ROTATION_GRACE.
  def rotate_secret!
    update!(previous_signing_secret: signing_secret, previous_secret_expires_at: ROTATION_GRACE.from_now,
            signing_secret: self.class.generate_secret)
  end

  # The secrets every delivery is signed with right now.
  def signing_secrets
    previous = previous_signing_secret if previous_secret_expires_at&.future?
    [ signing_secret, previous ].compact
  end

  def masked_signing_secret
    "#{SECRET_PREFIX}…#{signing_secret.to_s.last(4)}"
  end

  def self.generate_secret
    "#{SECRET_PREFIX}#{SecureRandom.alphanumeric(40)}"
  end

  # Blocks requests to the server's own network (SSRF). Checked on save; the
  # delivery job resolves the host once more and connects to that exact IP
  # (see .resolve_public_address), so DNS can't change in between.
  def self.safe_url?(raw)
    uri = URI.parse(raw.to_s)
    return false unless uri.is_a?(URI::HTTP) && uri.host.present?
    return false if uri.scheme != "https" && !allow_insecure?
    return true if allow_insecure? # dev/test: local receivers are expected

    resolve_public_address(uri.host).present?
  rescue URI::InvalidURIError
    false
  end

  # Resolves the host ONCE and returns an address to connect to, or nil when
  # it doesn't resolve or ANY of its addresses is private.
  def self.resolve_public_address(host)
    addresses = Resolv.getaddresses(host.to_s.delete_prefix("[").delete_suffix("]"))
    return nil if addresses.empty? || addresses.any? { |ip| private_address?(ip) }

    addresses.first
  end

  def self.private_address?(ip)
    addr = IPAddr.new(ip)
    addr = addr.native if addr.ipv4_mapped?
    addr.loopback? || addr.private? || addr.link_local? || BLOCKED_RANGES.any? { |range| range.include?(addr) }
  rescue IPAddr::InvalidAddressError
    true
  end

  def self.allow_insecure?
    Rails.env.local?
  end

  def as_json(*)
    { url: url, active: active, masked_signing_secret: masked_signing_secret, updated_at: updated_at&.iso8601 }
  end

  # Only for the responses that create or rotate the secret.
  def as_json_with_secret
    as_json.merge(signing_secret: signing_secret)
  end

  private

  def assign_secret
    self.signing_secret ||= self.class.generate_secret
  end

  def url_must_be_safe
    return if url.blank?

    errors.add(:url, "must be a public https URL") unless self.class.safe_url?(url)
  end
end
