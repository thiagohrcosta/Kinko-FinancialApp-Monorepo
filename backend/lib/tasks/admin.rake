namespace :admin do
  desc "Make a user an admin: bin/rails \"admin:promote[person@example.com]\""
  task :promote, [ :email ] => :environment do |_, args|
    user = User.find_by!(email: args.fetch(:email).strip.downcase)
    User.transaction do
      user.clients.update_all(account_manager_id: nil)
      user.update!(role: "admin", account_manager: nil)
    end
    puts "#{user.email} is now an admin."
  end
end
