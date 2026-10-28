#!/bin/bash
set -euo pipefail
set +x
mkdir -p build
# A scheme name is generated from the ASCII slug, while the display name stays Arabic.
workspace_path="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
project_path="$(find ios -maxdepth 1 -name '*.xcodeproj' -print -quit)"
scheme_name="$(basename "$project_path" .xcodeproj)"
export SHAMEL_XCODE_PROJECT="$project_path"
ruby - <<'RUBY'
require 'xcodeproj'
project = Xcodeproj::Project.open(ENV.fetch('SHAMEL_XCODE_PROJECT'))
project.targets.select { |target| target.product_type == 'com.apple.product-type.application' }.each do |target|
  target.build_configurations.each do |config|
    config.build_settings['DEVELOPMENT_TEAM'] = ENV.fetch('IOS_TEAM_ID')
    config.build_settings['CODE_SIGN_STYLE'] = 'Manual'
    config.build_settings['CODE_SIGN_IDENTITY'] = ENV.fetch('IOS_SIGN_IDENTITY')
    config.build_settings['PROVISIONING_PROFILE_SPECIFIER'] = ENV.fetch('IOS_PROFILE_UUID')
  end
end
project.save
RUBY
xcodebuild -workspace "$workspace_path" -scheme "$scheme_name" -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$PWD/build/Shamel.xcarchive" \
  OTHER_CODE_SIGN_FLAGS="--keychain $SHAMEL_SIGNING_DIR/signing.keychain-db" archive > build/archive.log 2>&1
xcodebuild -exportArchive -archivePath "$PWD/build/Shamel.xcarchive" \
  -exportPath "$PWD/build/export" -exportOptionsPlist "$SHAMEL_SIGNING_DIR/ExportOptions.plist" > build/export.log 2>&1
ipa_path="$(find build/export -maxdepth 1 -name '*.ipa' -print -quit)"
test -n "$ipa_path"
cp "$ipa_path" build/Shamel.ipa
python3 verify_ipa.py build/Shamel.ipa
