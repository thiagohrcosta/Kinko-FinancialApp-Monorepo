# Cross-origin requests from browsers.
#
# The Next.js web app calls Rails server-side (BFF) and the native mobile app
# isn't subject to CORS, so neither needs this. It is for the mobile app
# running in a browser (`npx expo start --web`, http://localhost:8081) and any
# other browser client you list in KINKO_CORS_ORIGINS (comma-separated).
# Merchant API keys must never be used from a browser, so production allows
# no origin unless you set it explicitly.
origins = ENV.fetch("KINKO_CORS_ORIGINS") do
  Rails.env.development? ? "http://localhost:8081,http://localhost:19006" : ""
end.split(",").map(&:strip).reject(&:empty?)

if origins.any?
  Rails.application.config.middleware.insert_before 0, Rack::Cors do
    allow do
      origins(*origins)
      resource "/api/*", headers: :any, methods: %i[get post put patch delete options head]
    end
  end
end
