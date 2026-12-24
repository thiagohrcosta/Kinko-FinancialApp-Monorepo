require "rails_helper"

RSpec.describe Credit::InstallmentPlan do
  def plan(cents, n, interest_free: true) = described_class.new(amount_cents: cents, installments: n, interest_free: interest_free)

  it "adds up exactly to the price for every count, with the leftover cents first" do
    expect(plan(100_00, 3).amounts).to eq([ 33_34, 33_33, 33_33 ])
    [ 1, 7, 99, 1_00, 1_234_57, 9_999_999 ].product((1..12).to_a).each do |cents, n|
      next if n > cents
      expect(plan(cents, n).amounts.sum).to eq(cents)
      expect(plan(cents, n).interest_cents).to eq(0)
    end
  end

  it "charges 1% a month on what is left when the store doesn't offer it interest-free" do
    # Annuity: 1200 * 0.01 / (1 - 1.01^-12) = 106.6185...
    expect(plan(1_200_00, 12, interest_free: false).as_json).to include(
      installment_cents: 106_62, total_cents: 1_279_44, interest_cents: 79_44, interest_free: false
    )
  end

  it "never charges interest on a single payment" do
    expect(plan(100_00, 1, interest_free: false).interest_cents).to eq(0)
  end

  it "only offers what the store allows" do
    charge = build(:payment_request, amount_cents: 100_00, max_installments: 3)
    expect(described_class.options(charge).map(&:installments)).to eq([ 1, 2, 3 ])
    expect { described_class.find!(charge, 4) }.to raise_error(Credit::InvalidInstallments)
    expect { described_class.find!(charge, "2.5") }.to raise_error(Credit::InvalidInstallments)
    charge.max_installments = 0
    expect { described_class.find!(charge, 1) }.to raise_error(Credit::CardNotAccepted)
  end
end
