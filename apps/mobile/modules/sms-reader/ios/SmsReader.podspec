Pod::Spec.new do |s|
  s.name           = 'SmsReader'
  s.version        = '1.0.0'
  s.summary        = 'Tijori on iPhone: reads PDFs and bill photos on the phone, posts alerts and reminders.'
  s.description    = 'PDFKit text, Vision text, local notifications. SMS reading is Android only.'
  s.author         = ''
  s.homepage       = 'https://github.com/raghavvsobti/tijori'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'PDFKit', 'Vision', 'UserNotifications'
  s.source_files   = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
end
