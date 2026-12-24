require "rails_helper"

RSpec.describe ApplicationCable::NotificationsChannel, type: :channel do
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
end
