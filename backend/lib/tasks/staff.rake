namespace :staff do
  desc "Give a staff role: bin/rails \"staff:promote[person@example.com,general_manager]\" (or account_manager)"
  task :promote, [ :email, :role ] => :environment do |_, args|
    role = args.fetch(:role)
    abort "role must be general_manager or account_manager" unless %w[general_manager account_manager].include?(role)

    user = User.find_by!(email: args.fetch(:email).strip.downcase)
    User.transaction do
      user.clients.update_all(account_manager_id: nil) if role != "account_manager"
      user.update!(role: role, account_manager: nil)
    end
    puts "#{user.email} is now #{role.humanize(capitalize: false)}."
  end

  desc "Take a staff role away: bin/rails \"staff:demote[person@example.com]\""
  task :demote, [ :email ] => :environment do |_, args|
    user = User.find_by!(email: args.fetch(:email).strip.downcase)
    User.transaction do
      user.clients.update_all(account_manager_id: nil)
      user.update!(role: "customer")
    end
    puts "#{user.email} is now a customer."
  end
end
