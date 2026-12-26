Rails.application.routes.draw do
  devise_for :users
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # Merchant API reference (OpenAPI 3.1, see docs/openapi.yaml)
  get "api-docs", to: "api_docs#show"
  get "api-docs/openapi.:format", to: "api_docs#spec", constraints: { format: /yaml|json/ }

  # Defines the root path route ("/")
  # root "posts#index"
  # namespace :api do
  namespace :api do
    namespace :v1 do
      post "auth/register", to: "auth#register"
      post "auth/login",    to: "auth#login"

      resources :accounts, only: [ :index, :show, :create ] do
        collection do
          get :balance
          get :transactions
          get :insights
        end

        member do
          get :balance
        end
      end

      resources :deposits, only: [ :create ]
      resources :transfers, only: [ :create ]

      # Payer side: preview and pay a copy-and-paste payment code.
      resources :payment_requests, only: [ :show ], param: :code do
        member do
          post :pay
          get :qr
        end
      end

      # Hosted checkout page data (public, by payment code).
      resources :checkout, only: [ :show ], param: :code, controller: "checkout" do
        member do
          post :simulate
          # Kinko credit card, authorized in the customer's Kinko app.
          post "card_authorizations", action: :request_card_authorization
          get "card_authorizations/:id", action: :card_authorization
          post "card_authorizations/:id/verify", action: :verify_card_authorization
        end
      end

      # Customer side of credit: card, overdraft, invoices, authorizations.
      resource :credit_card, only: [ :show, :update ] do
        post :application, action: :apply
        get :invoices
        get "invoices/:id", action: :invoice
        post "invoices/:id/pay", action: :pay_invoice
      end
      resources :card_authorizations, only: [ :index ] do
        member do
          post :approve
          post :deny
        end
      end

      # Customer side of loans: ask, read an offer, accept, pay.
      resources :loans, only: [ :index, :show, :create, :update ] do
        scope module: :loans do
          resource :acceptance, only: [ :create ]
          resource :refusal, only: [ :create ]
          resource :payoff, only: [ :create ]
          resources :installments, only: [], param: :number do
            resource :payment, only: [ :create ]
          end
        end
      end

      # Account managers (their own clients) and general managers (every client).
      namespace :portfolio do
        resource :overview, only: [ :show ]
        resource :collections, only: [ :show ]
        resources :clients, only: [ :index, :show ] do
          resource :limits, only: [ :update ]
          resource :application, only: [] do
            resource :approval, only: [ :create ], controller: "application_approvals"
            resource :decline, only: [ :create ], controller: "application_declines"
          end
          resources :interactions, only: [ :create ]
          resources :access_block_requests, only: [ :create ]
          resources :loans, only: [ :create ]
        end
        resources :interactions, only: [] do
          resource :completion, only: [ :create ], controller: "interaction_completions"
        end
        resources :loans, only: [] do
          resource :approval, only: [ :create ], controller: "loan_approvals"
          resource :decline, only: [ :create ], controller: "loan_declines"
        end
      end

      # General managers only.
      namespace :management do
        resource :overview, only: [ :show ]
        resource :approvals, only: [ :show ]
        resources :staff, only: [ :index, :create, :destroy ], controller: "staff"
        resources :assignments, only: [ :create ]
        resources :access_blocks, only: [ :index, :create, :destroy ]
        resources :access_block_requests, only: [] do
          resource :approval, only: [ :create ], controller: "access_block_approvals"
          resource :rejection, only: [ :create ], controller: "access_block_rejections"
        end
        get "activity", to: "activities#index"
      end

      namespace :admin do
        resources :credit_applications, only: [ :index, :show ] do
          member do
            post :approve
            post :decline
          end
        end
        resources :credit_cards, only: [ :index, :update ]
      end

      # Merchant side: Kinko API key (integrations) or business JWT (dashboard).
      namespace :merchant do
        resources :payment_requests, only: [ :index, :show, :create ] do
          member do
            post :cancel
            post :simulate_payment
          end
          resources :refunds, only: [ :index, :create ]
        end
        resources :payouts, only: [ :show, :create ]
        resources :api_keys, only: [ :index, :create, :destroy ]
        resource :card_settings, only: [ :show, :update ]
        resource :webhook_endpoint, only: [ :show, :update, :destroy ] do
          post :rotate_secret
        end
        resources :webhook_deliveries, only: [] do
          member { post :redeliver }
        end
      end

      namespace :webhooks do
        post "stripe", to: "stripe#create"
      end
    end
  end
end
