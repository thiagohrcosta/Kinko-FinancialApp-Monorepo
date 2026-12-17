# Public URL of the Kinko web app. The hosted checkout page for a charge is
# "#{checkout_base_url}/pay/<code>" (returned to merchants as checkout_url).
Rails.application.config.x.kinko.checkout_base_url =
  ENV.fetch("KINKO_CHECKOUT_BASE_URL", "http://localhost:3001").chomp("/")
