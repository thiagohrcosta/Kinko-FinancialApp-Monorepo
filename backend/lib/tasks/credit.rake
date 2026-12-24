namespace :credit do
  desc "Run the credit calendar now (invoices, automatic debit, interest, blocks). Only production schedules it."
  task daily: :environment do
    CreditDailyJob.perform_now
    puts "Credit cycle finished for #{Date.current}."
  end
end
