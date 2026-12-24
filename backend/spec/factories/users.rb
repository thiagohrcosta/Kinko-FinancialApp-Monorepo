FactoryBot.define do
  factory :user do
    sequence(:email) { |n| "user#{n}@example.com" }
    password { "SecurePassword123!" }
    password_confirmation { password }
    full_name { "Test User" }
    document_number { "12345678901" }
    phone_number { "+5511999999999" }
    address_street { "Main Street" }
    address_number { "100" }
    address_complement { "Apt 10" }
    address_neighborhood { "Downtown" }
    address_city { "Sao Paulo" }
    address_state { "SP" }
    address_zip_code { "01000-000" }

    trait(:account_manager) { role { "account_manager" } }
    trait(:general_manager) { role { "general_manager" } }

    trait :business do
      user_type { "business" }
      business_name { "Acme Motors" }
      business_sector { "automotive" }
    end
  end
end
