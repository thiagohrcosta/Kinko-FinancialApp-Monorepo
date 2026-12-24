namespace :admin do
  desc "Make a user an admin: bin/rails \"admin:promote[person@example.com]\""
  task :promote, [ :email ] => :environment do |_, args|
    user = User.find_by!(email: args.fetch(:email).strip.downcase)
    user.update!(role: "admin")
    puts "#{user.email} is now an admin."
  end
end
