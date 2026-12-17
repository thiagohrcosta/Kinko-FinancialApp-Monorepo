# The public merchant API reference and explorer, generated from docs/openapi.yaml:
#   GET /api-docs               interactive reference (Scalar) with the Kinko brand:
#                               paste a test key (kinko_sk_test_…) and send real requests
#   GET /api-docs/openapi.yaml  OpenAPI 3.1 document (import it into Postman or Insomnia)
#   GET /api-docs/openapi.json  the same, as JSON
#
# Served by the API itself, so "Test request" calls are same-origin and need no CORS.
# The page is app/views/api_docs/show.html.erb; the logo and favicon live in
# public/api-docs/ (copies of the web app's files).
class ApiDocsController < ActionController::API
  SPEC_PATH = Rails.root.join("docs/openapi.yaml")
  TEMPLATE_PATH = Rails.root.join("app/views/api_docs/show.html.erb")

  # Scalar's theme variables, set to the Kinko palette (web/src/app/globals.css).
  THEME_CSS = <<~CSS.freeze
    .light-mode, .dark-mode {
      --scalar-font: "Roboto", system-ui, sans-serif;
      --scalar-font-code: "Roboto Mono", ui-monospace, monospace;
      --scalar-radius: 8px;
      --scalar-radius-lg: 12px;
      --scalar-radius-xl: 16px;
    }
    .light-mode {
      --scalar-color-1: #1f212a;
      --scalar-color-2: #4a4c55;
      --scalar-color-3: #888888;
      --scalar-color-accent: #d01c1c;
      --scalar-background-1: #ffffff;
      --scalar-background-2: #fff8f8;
      --scalar-background-3: #fbeeee;
      --scalar-background-accent: #fff1f1;
      --scalar-border-color: #f1e4e4;
      --scalar-button-1: #d01c1c;
      --scalar-button-1-hover: #b30000;
      --scalar-button-1-color: #ffffff;
      --scalar-color-green: #16a34a;
      --scalar-color-red: #dc2626;
      --scalar-color-blue: #2563eb;
      --scalar-color-orange: #ea580c;
      --scalar-color-purple: #7c3aed;
    }
    .dark-mode {
      --scalar-color-1: #f2f2f4;
      --scalar-color-2: #c8c9cf;
      --scalar-color-3: #8d8f99;
      --scalar-color-accent: #ff5a5f;
      --scalar-background-1: #16171d;
      --scalar-background-2: #1d1f26;
      --scalar-background-3: #262832;
      --scalar-background-accent: rgba(245, 47, 53, 0.14);
      --scalar-border-color: #2a2c35;
      --scalar-button-1: #f52f35;
      --scalar-button-1-hover: #ff5a5f;
      --scalar-button-1-color: #ffffff;
    }
    .light-mode .t-doc__sidebar, .light-mode .sidebar {
      --scalar-sidebar-background-1: #fffafa;
      --scalar-sidebar-item-hover-background: #fff1f1;
      --scalar-sidebar-item-active-background: #ffe4e4;
      --scalar-sidebar-color-active: #d01c1c;
      --scalar-sidebar-border-color: #f1e4e4;
      --scalar-sidebar-search-background: #ffffff;
      --scalar-sidebar-search-border-color: #f1e4e4;
    }
    .dark-mode .t-doc__sidebar, .dark-mode .sidebar {
      --scalar-sidebar-background-1: #121318;
      --scalar-sidebar-item-hover-background: rgba(245, 47, 53, 0.10);
      --scalar-sidebar-item-active-background: rgba(245, 47, 53, 0.18);
      --scalar-sidebar-color-active: #ff8a8a;
      --scalar-sidebar-border-color: #2a2c35;
    }
    /* Introduction title in the brand gradient. */
    .section-header-wrapper h1, .introduction-section h1 {
      background: linear-gradient(90deg, #ff3b3b, #b30000);
      -webkit-background-clip: text; background-clip: text; color: transparent;
      font-weight: 900; letter-spacing: -0.01em;
    }
  CSS

  SCALAR_CONFIG = {
    url: "/api-docs/openapi.yaml",
    theme: "default",
    layout: "modern",
    customCss: THEME_CSS,
    withDefaultFonts: false,
    favicon: "/api-docs/favicon.png",
    metaData: { title: "Kinko API reference" },
    # The test key is the credential developers try requests with, and it
    # stays filled in between visits (stored in this browser only).
    authentication: { preferredSecurityScheme: "ApiKey" },
    persistAuth: true,
    defaultHttpClient: { targetKey: "shell", clientKey: "curl" },
    hiddenClients: { shell: [ "httpie", "wget" ] },
    showDeveloperTools: "never",
    agent: { disabled: true },
    documentDownloadType: "both"
  }.freeze

  def show
    html = ERB.new(TEMPLATE_PATH.read).result_with_hash(
      # Links to the web app (developer portal, dashboard), HTML-escaped.
      web_url: ERB::Util.html_escape(Rails.configuration.x.kinko.checkout_base_url.to_s.chomp("/")),
      # to_json escapes <, > and & as \u003c…, so the config is safe inside <script>.
      scalar_config_json: SCALAR_CONFIG.to_json
    )
    render html: html.html_safe, content_type: "text/html" # rubocop:disable Rails/OutputSafety
  end

  def spec
    if params[:format] == "json"
      render json: YAML.safe_load_file(SPEC_PATH, aliases: true)
    else
      send_file SPEC_PATH, type: "application/yaml", disposition: "inline"
    end
  end
end
