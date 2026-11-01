#!/bin/bash
set -euo pipefail
set +x

evidence_dir="$PWD/build/price-search-smoke"
mkdir -p "$evidence_dir"

workspace_path="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
project_path="$(find ios -maxdepth 1 -name '*.xcodeproj' -print -quit)"
scheme_name="$(basename "$project_path" .xcodeproj)"
derived_data="$PWD/build/price-search-smoke-derived-data"

xcodebuild \
  -workspace "$workspace_path" \
  -scheme "$scheme_name" \
  -configuration Release \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$derived_data" \
  CODE_SIGNING_ALLOWED=NO \
  build > "$evidence_dir/xcodebuild.log" 2>&1

device_id="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; data=json.load(sys.stdin)["devices"]; print(next(device["udid"] for runtime, devices in data.items() if "iOS" in runtime for device in devices if "iPhone 16 Pro" in device["name"]))')"
xcrun simctl boot "$device_id" 2>/dev/null || true
xcrun simctl bootstatus "$device_id" -b

app_path="$(find "$derived_data/Build/Products/Release-iphonesimulator" -maxdepth 1 -type d -name '*.app' -print -quit)"
test -n "$app_path"
bundle_identifier="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app_path/Info.plist")"

xcrun simctl install "$device_id" "$app_path"
xcrun simctl spawn "$device_id" log erase 2>/dev/null || true
xcrun simctl launch "$device_id" "$bundle_identifier" | tee "$evidence_dir/launch.txt"

# The test-only build opens the Prices screen and searches the live official
# Haraj SearchResultsPage JSON-LD for "ايفون 16". Noon and Jarir must stay
# explicitly marked as manual sources instead of showing invented prices.
sleep 28
xcrun simctl io "$device_id" screenshot "$evidence_dir/live-haraj-price-search.png"
swift validate_launch_screenshot.swift "$evidence_dir/live-haraj-price-search.png" | tee "$evidence_dir/live-haraj-price-search-validation.txt"

xcrun simctl spawn "$device_id" log show --style compact --last 4m \
  --predicate 'process == "shaml"' > "$evidence_dir/runtime.log" 2>&1 || true

if grep -Eiq 'Cannot find native module|Fatal JavaScript|Unhandled JS Exception|RCTFatal|Terminating app due to uncaught exception' "$evidence_dir/runtime.log"; then
  echo "A fatal runtime error was found in the price-search smoke log." >&2
  exit 1
fi

echo "Live Haraj price-search smoke test completed for $bundle_identifier."
