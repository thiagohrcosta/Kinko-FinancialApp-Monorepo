module Api
  module V1
    class AuthController < ApplicationController
      include Authenticatable
      skip_before_action :authenticate_user!

      # POST /api/v1/auth/register
      def register
        user = User.new(user_params)
        if user.save
          token = user.session_token
          render json: { token: token, user: user }, status: :created
        else
          render json: { errors: user.errors.full_messages }, status: :unprocessable_entity
        end
      end

      # POST /api/v1/auth/login
      def login
        email = params[:email].to_s.strip.downcase
        user = User.find_by(email: email)

        if user&.valid_password?(params[:password])
          # Only after the right password: nobody else learns about the block.
          return render_access_blocked if user.access_blocked?

          token = user.session_token
          render json: { token: token, user: user }, status: :ok
        else
          render json: { error: "Invalid email or password" }, status: :unauthorized
        end
      end

      private

      def user_params
        params.permit(
          :email,
          :full_name,
          :user_type,
          :business_name,
          :business_sector,
          :document_number,
          :phone_number,
          :address_street,
          :address_number,
          :address_city,
          :address_complement,
          :address_state,
          :address_neighborhood,
          :address_zip_code,
          :password,
          :password_confirmation
        )
      end
    end
  end
end
