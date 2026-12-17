# The public merchant API reference and explorer, generated from docs/openapi.yaml:
#   GET /api-docs               interactive reference (Scalar): paste a test key
#                               (kinko_sk_test_…) and send real requests
#   GET /api-docs/openapi.yaml  OpenAPI 3.1 document (import it into Postman or Insomnia)
#   GET /api-docs/openapi.json  the same, as JSON
#
# Served by the API itself, so "Test request" calls are same-origin and need no CORS.
class ApiDocsController < ActionController::API
  SPEC_PATH = Rails.root.join("docs/openapi.yaml")

  SCALAR_CONFIG = {
    url: "/api-docs/openapi.yaml",
    theme: "default",
    layout: "modern",
    metaData: { title: "Kinko API reference" },
    # The test key is the credential developers try requests with, and it
    # stays filled in between visits (stored in this browser only).
    authentication: { preferredSecurityScheme: "ApiKey" },
    persistAuth: true,
    defaultHttpClient: { targetKey: "shell", clientKey: "curl" },
    hiddenClients: { shell: [ "httpie", "wget" ] },
    showDeveloperTools: "never",
    agent: { disabled: true },
    hideClientButton: false,
    documentDownloadType: "both"
  }.freeze

  def show
    render html: <<~HTML.html_safe, content_type: "text/html" # rubocop:disable Rails/OutputSafety
      <!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Kinko API reference</title>
          <style>:root { --scalar-color-accent: #d01c1c; }</style>
        </head>
        <body>
          <div id="app"></div>
          <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference@1"></script>
          <script>Scalar.createApiReference("#app", #{SCALAR_CONFIG.to_json});</script>
        </body>
      </html>
    HTML
  end

  def spec
    if params[:format] == "json"
      render json: YAML.safe_load_file(SPEC_PATH, aliases: true)
    else
      send_file SPEC_PATH, type: "application/yaml", disposition: "inline"
    end
  end
end
