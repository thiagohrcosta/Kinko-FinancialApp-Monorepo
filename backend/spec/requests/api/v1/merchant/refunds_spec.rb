require "rails_helper"

RSpec.describe "Api::V1::Merchant::Refunds", type: :request do
  let(:merchant) { create(:user, :business) }
  let(:payer) { create(:user) }
  let(:key) { MerchantApiKey.issue!(user: merchant, name: "Store") }
  let(:headers) { api_key_headers(key) }
  let(:charge) { create(:payment_request, merchant: merchant, amount_cents: 80_00) }

  before { WebhookEndpoint.create!(user: merchant, url: "https://merchant.example/hooks") }

  def pay!(request = charge)
    fund(payer, 100_00)
    Payments::PayPaymentRequest.new.call(code: request.code, payer: payer)
  end

  def refund(params = {}, extra_headers = {}, id = charge.public_id)
    post "/api/v1/merchant/payment_requests/#{id}/refunds", params: params, headers: headers.merge(extra_headers), as: :json
  end

  it "refunds the whole charge by default and moves the money back" do
    pay!

    refund({ reason: "Out of stock" })

    expect(response).to have_http_status(:created)
    expect(json).to include("object" => "refund", "amount_cents" => 80_00, "currency" => "USD",
                            "reason" => "Out of stock", "status" => "succeeded", "livemode" => true)
    expect(balance_of(merchant)).to eq(0)
    expect(balance_of(payer)).to eq(100_00)

    charge_json = charge.reload.as_merchant_json
    expect(charge_json).to include(status: "paid", amount_refunded_cents: 80_00, refunded: true)
    expect(charge_json[:refunds].first[:id]).to eq(json["id"])
  end

  it "writes balanced ledger legs under the refund id" do
    pay!
    refund({ amount_cents: 30_00 })

    legs = LedgerEntry.where(transaction_id: json["id"])
    expect(legs.map { |l| [ l.account_id, l.entry_type, l.amount_cents ] }).to contain_exactly(
      [ merchant.primary_account.id, "debit", 30_00 ], [ payer.primary_account.id, "credit", 30_00 ]
    )
    expect(legs.find_by(entry_type: "credit").description).to eq("Refund from #{merchant.display_name}: Order #1001")
  end

  it "allows several partial refunds up to the amount paid" do
    pay!

    refund({ amount_cents: 30_00 })
    refund({ amount_cents: 50_00 })
    expect(response).to have_http_status(:created)

    refund({ amount_cents: 1 })
    expect(response).to have_http_status(:unprocessable_content)
    expect(error_code).to eq("refund_exceeds_amount")

    expect(charge.reload).to have_attributes(amount_refunded_cents: 80_00)
    get "/api/v1/merchant/payment_requests/#{charge.public_id}/refunds", headers: headers
    expect(json["data"].pluck("amount_cents")).to eq([ 30_00, 50_00 ])
  end

  it "refuses a refund larger than what is left, an invalid amount and an unpaid charge" do
    refund
    expect(response).to have_http_status(:unprocessable_content)
    expect(error_code).to eq("not_refundable")

    pay!
    refund({ amount_cents: 80_01 })
    expect(error_code).to eq("refund_exceeds_amount")

    [ 0, -5, "abc", 1.5 ].each do |bad|
      refund({ amount_cents: bad })
      expect(json["error"]).to include("code" => "parameter_invalid", "param" => "amount_cents"), "accepted #{bad.inspect}"
    end
    expect(Refund.count).to eq(0)
  end

  it "fails without changing anything when the merchant's balance is too low" do
    pay!
    other = create(:user)
    AccountRepository.with_locked(merchant.primary_account.uuid, other.primary_account.uuid) do |from, to|
      money = Accounts::Money.new(70_00, "USD")
      from.debit!(money, transaction_id: "spent")
      to.credit!(money, transaction_id: "spent")
    end

    refund

    expect(response).to have_http_status(:unprocessable_content)
    expect(json["error"]).to include("type" => "payment_error", "code" => "insufficient_funds_for_refund")
    expect(Refund.count).to eq(0)
    expect(charge.reload.amount_refunded_cents).to eq(0)
    expect(balance_of(payer)).to eq(20_00)
  end

  it "replays a refund for the same Idempotency-Key and rejects a reuse with different parameters" do
    pay!

    refund({ amount_cents: 10_00 }, "Idempotency-Key" => "rf-1")
    first = json
    refund({ amount_cents: 10_00 }, "Idempotency-Key" => "rf-1")

    expect(response).to have_http_status(:ok)
    expect(json["id"]).to eq(first["id"])
    expect(balance_of(payer)).to eq(30_00)

    refund({ amount_cents: 20_00 }, "Idempotency-Key" => "rf-1")
    expect(response).to have_http_status(:conflict)
    expect(error_code).to eq("idempotency_conflict")
  end

  it "notifies the merchant with a payment_request.refunded webhook" do
    pay!
    refund({ amount_cents: 5_00 })

    delivery = WebhookDelivery.where(event_type: "payment_request.refunded").sole
    expect(delivery.payload["data"]).to include("id" => charge.public_id, "amount_refunded_cents" => 5_00, "refunded" => false)
  end

  it "refunds test charges without touching the ledger" do
    test_key = MerchantApiKey.issue!(user: merchant, name: "Sandbox", livemode: false)
    test_charge = create(:payment_request, merchant: merchant, livemode: false)
    Payments::SimulatePayment.new.call(payment_request: test_charge)

    expect do
      post "/api/v1/merchant/payment_requests/#{test_charge.public_id}/refunds", headers: api_key_headers(test_key)
    end.not_to change(LedgerEntry, :count)

    expect(response).to have_http_status(:created)
    expect(json["livemode"]).to be(false)
  end

  it "does not find another merchant's charge" do
    other_charge = create(:payment_request, merchant: create(:user, :business, email: "other@example.com"))

    refund({}, {}, other_charge.public_id)

    expect(response).to have_http_status(:not_found)
  end

  it "refuses while the merchant's account is blocked" do
    pay!
    merchant.primary_account.block!("debt")
    refund
    expect(error_code).to eq("account_blocked")
  end
end
