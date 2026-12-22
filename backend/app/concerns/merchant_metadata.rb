# Free-form string key/values for the merchant's own use (max 20 keys).
module MerchantMetadata
  private

  def metadata_param
    raw = params[:metadata]
    return {} if raw.blank?
    raise Payments::InvalidParams.new("metadata must be an object", param: "metadata") unless raw.respond_to?(:to_unsafe_h)

    hash = raw.to_unsafe_h.transform_values(&:to_s)
    raise Payments::InvalidParams.new("metadata accepts at most 20 keys", param: "metadata") if hash.size > 20

    hash.to_h { |k, v| [ k.to_s.first(40), v.first(500) ] }
  end
end
