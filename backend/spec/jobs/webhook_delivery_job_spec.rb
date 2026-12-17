require "rails_helper"

RSpec.describe WebhookDeliveryJob, type: :job do
  let(:merchant) { create(:user, :business) }
  let!(:endpoint) { WebhookEndpoint.create!(user: merchant, url: "https://merchant.example/hooks") }
  let!(:delivery) do
    WebhookDelivery.enqueue_for(user: merchant, event_type: "payment_request.paid", data: { id: "pr_1", livemode: true })
  end

  # Captures the outgoing connection and request instead of hitting the network.
  def stub_http(response_class = Net::HTTPOK, code = "200", raise_error: nil)
    sent = { starts: 0 }
    allow_any_instance_of(Net::HTTP).to receive(:start) do |http, &block|
      sent[:starts] += 1
      sent.merge!(host: http.address, port: http.port, ipaddr: http.ipaddr, use_ssl: http.use_ssl?,
                  open_timeout: http.open_timeout, read_timeout: http.read_timeout)
      conn = Object.new
      conn.define_singleton_method(:request) do |req|
        raise raise_error if raise_error

        sent[:request] = req
        response_class.new("1.1", code, "msg")
      end
      block.call(conn)
    end
    sent
  end

  it "POSTs the signed payload and marks the delivery succeeded" do
    sent = stub_http

    described_class.perform_now(delivery.id)

    req = sent[:request]
    expect(sent).to include(host: "merchant.example", port: 443, use_ssl: true, open_timeout: 5, read_timeout: 5)
    expect(req["Content-Type"]).to eq("application/json")
    expect(req["Kinko-Event-Id"]).to eq("evt_#{delivery.reload.public_id}")
    expect(Webhooks::Signature.valid?(req.body, req["Kinko-Signature"], endpoint.signing_secret)).to be(true)
    expect(JSON.parse(req.body)).to include("object" => "event", "type" => "payment_request.paid", "livemode" => true,
                                            "data" => { "id" => "pr_1", "livemode" => true })

    expect(delivery.reload).to have_attributes(status: "succeeded", attempts: 1, last_response_code: 200, last_error: nil)
    expect(delivery.delivered_at).to be_present
  end

  it "signs with the new and the previous secret right after a rotation" do
    sent = stub_http
    old_secret = endpoint.signing_secret
    endpoint.rotate_secret!

    described_class.perform_now(delivery.id)

    req = sent[:request]
    expect(req["Kinko-Signature"].scan("v1=").size).to eq(2)
    expect(Webhooks::Signature.valid?(req.body, req["Kinko-Signature"], endpoint.signing_secret)).to be(true)
    expect(Webhooks::Signature.valid?(req.body, req["Kinko-Signature"], old_secret)).to be(true)
  end

  it "does not send a delivery twice once it succeeded" do
    sent = stub_http
    described_class.perform_now(delivery.id)
    described_class.perform_now(delivery.id)

    expect(sent[:starts]).to eq(1)
  end

  it "records a non-2xx response and schedules a retry" do
    stub_http(Net::HTTPInternalServerError, "500")

    expect { described_class.perform_now(delivery.id) }.to have_enqueued_job(described_class).with(delivery.id)
    expect(delivery.reload).to have_attributes(status: "pending", attempts: 1, last_response_code: 500, last_error: "HTTP 500")
  end

  it "records network errors and schedules a retry" do
    stub_http(raise_error: Net::OpenTimeout)

    expect { described_class.perform_now(delivery.id) }.to have_enqueued_job(described_class)
    expect(delivery.reload).to have_attributes(status: "pending", last_error: "Net::OpenTimeout")
  end

  it "marks the delivery failed after the last attempt" do
    stub_http(Net::HTTPInternalServerError, "500")
    job = described_class.new(delivery.id)
    job.exception_executions = { "[WebhookDeliveryJob::DeliveryFailed]" => described_class::MAX_ATTEMPTS - 1 }

    job.perform_now

    expect(delivery.reload.status).to eq("failed")
  end

  describe "retry schedule" do
    it "keeps retrying for more than 24 hours (a merchant down for 2 h still gets the event)" do
      expect(described_class::MAX_ATTEMPTS).to eq(8)
      expect(described_class::RETRY_SCHEDULE.sum).to be > 24.hours
      expect(described_class::RETRY_SCHEDULE.take_while { |w| w < 2.hours }.sum).to be < 2.hours
    end

    it "waits the scheduled time plus up to 10% jitter" do
      described_class::RETRY_SCHEDULE.each_with_index do |wait, i|
        delay = described_class.retry_delay(i + 1)
        expect(delay).to be_between(wait, wait * 1.1)
      end
      expect(described_class.retry_delay(99)).to be_between(24.hours, 24.hours * 1.1)
    end

    it "enqueues the first retry about a minute later" do
      stub_http(Net::HTTPInternalServerError, "500")

      freeze_time do
        described_class.perform_now(delivery.id)
        retry_job = enqueued_jobs.find { |j| j["job_class"] == "WebhookDeliveryJob" && j["executions"] == 1 }
        expect(Time.zone.parse(retry_job["scheduled_at"])).to be_between(1.minute.from_now, 66.seconds.from_now)
      end
    end
  end

  describe "SSRF protection outside development" do
    before { allow(WebhookEndpoint).to receive(:allow_insecure?).and_return(false) }

    it "does not send when the host now resolves to a private address" do
      sent = stub_http
      allow(Resolv).to receive(:getaddresses).and_return([ "10.0.0.7" ])

      expect { described_class.perform_now(delivery.id) }.to have_enqueued_job(described_class)
      expect(sent[:starts]).to eq(0)
      expect(delivery.reload.last_error).to eq("Unsafe URL")
    end

    it "connects to the IP it validated, so a DNS answer that changes can't reach a private address (rebinding)" do
      sent = stub_http
      # First answer public, any later answer private (short-TTL rebinding attack).
      allow(Resolv).to receive(:getaddresses).and_return([ "93.184.216.34" ], [ "127.0.0.1" ])

      described_class.perform_now(delivery.id)

      expect(sent).to include(host: "merchant.example", ipaddr: "93.184.216.34", use_ssl: true)
      expect(Resolv).to have_received(:getaddresses).once
      expect(delivery.reload.status).to eq("succeeded")
    end

    it "rejects the host when any of its addresses is private" do
      sent = stub_http
      allow(Resolv).to receive(:getaddresses).and_return([ "93.184.216.34", "169.254.169.254" ])

      expect { described_class.perform_now(delivery.id) }.to have_enqueued_job(described_class)
      expect(sent[:starts]).to eq(0)
    end
  end

  it "fails without sending when the endpoint was disabled" do
    sent = stub_http
    endpoint.update!(active: false)

    described_class.perform_now(delivery.id)

    expect(sent[:starts]).to eq(0)
    expect(delivery.reload).to have_attributes(status: "failed", last_error: "Endpoint disabled")
  end

  it "ignores deliveries that no longer exist" do
    expect { described_class.perform_now(0) }.not_to raise_error
  end
end
