require "rails_helper"

RSpec.describe NotificationsChannel, type: :channel do
  let(:user) { create(:user) }

  before { stub_connection }

  it "streams the user's notifications" do
    subscribe(token: user.session_token)
    expect(subscription).to be_confirmed
    expect(subscription).to have_stream_from("notifications:user:#{user.id}")
  end

  it "refuses a blocked login, and a session from before the block" do
    token = user.session_token
    user.update!(access_blocked_at: Time.current, access_blocked_reason: "x", session_version: 1)
    subscribe(token: user.session_token)
    expect(subscription).to be_rejected
    user.update!(access_blocked_at: nil, access_blocked_reason: nil)
    subscribe(token: token)
    expect(subscription).to be_rejected
  end

  it "refuses a missing or invalid token" do
    [ nil, "", "not-a-token", JsonWebToken.encode(user_id: 0) ].each do |token|
      subscribe(token: token)
      expect(subscription).to be_rejected
    end
  end

  it "delivers messages, and stops at once when the login is blocked" do
    subscribe(token: user.session_token)
    subscription.send(:relay, { "type" => "balance_updated" })
    expect(subscription.streams).not_to be_empty
    subscription.send(:relay, { "type" => "access_blocked" })
    expect(transmissions.map { |m| m["type"] }).to eq(%w[balance_updated access_blocked])
    expect(subscription).not_to have_streams
  end

  # Action Cable finds the class by the exact name the apps send.
  it "answers to the name the apps subscribe with" do
    expect(described_class.name).to eq("NotificationsChannel")
  end
end
