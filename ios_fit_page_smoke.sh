#!/bin/bash
set -euo pipefail
set +x

evidence_dir="$PWD/build/fit-page-smoke"
mkdir -p "$evidence_dir"

workspace_path="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
project_path="$(find ios -maxdepth 1 -name '*.xcodeproj' -print -quit)"
scheme_name="$(basename "$project_path" .xcodeproj)"
derived_data="$PWD/build/fit-page-smoke-derived-data"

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

# The test-only build starts with Google and Haraj in independent 50/50 panes.
# The WebViews are real 390-point native frames scaled uniformly to the measured
# pane widths; no pageZoom, viewport mutation, or site CSS is used.
sleep 22
xcrun simctl io "$device_id" screenshot "$evidence_dir/haraj-google-50-50.png"

# The test-only app scrolls the active Google WebView down at 28 seconds and
# back to the top at 39 seconds. Both transitions must resize the same mounted
# WebViews rather than loading new sources.
sleep 7
xcrun simctl io "$device_id" screenshot "$evidence_dir/chrome-auto-hidden.png"

sleep 11
xcrun simctl io "$device_id" screenshot "$evidence_dir/chrome-restored.png"

# At 50 seconds the test-only build enters Shamel full-screen mode.
sleep 11
xcrun simctl io "$device_id" screenshot "$evidence_dir/fullscreen.png"

# Validate after every time-sensitive capture. Compiling the Swift validator
# can take tens of seconds on a fresh runner and must not shift the states that
# each screenshot is intended to prove.
swift validate_launch_screenshot.swift "$evidence_dir/haraj-google-50-50.png" | tee "$evidence_dir/haraj-google-50-50-validation.txt"
swift validate_launch_screenshot.swift "$evidence_dir/chrome-auto-hidden.png" | tee "$evidence_dir/chrome-auto-hidden-validation.txt"
swift validate_launch_screenshot.swift "$evidence_dir/chrome-restored.png" | tee "$evidence_dir/chrome-restored-validation.txt"
swift validate_launch_screenshot.swift "$evidence_dir/fullscreen.png" | tee "$evidence_dir/fullscreen-validation.txt"

xcrun simctl spawn "$device_id" log show --style compact --last 5m \
  --predicate 'process == "shaml"' > "$evidence_dir/runtime.log" 2>&1 || true
grep 'FIT_METRICS' "$evidence_dir/runtime.log" > "$evidence_dir/fit-metrics.txt" || true

if grep -Eiq 'Cannot find native module|Fatal JavaScript|Unhandled JS Exception|RCTFatal|Terminating app due to uncaught exception' "$evidence_dir/runtime.log"; then
  echo "A fatal runtime error was found in the simulator log." >&2
  exit 1
fi

echo "Real-site fitted-page smoke test completed for $bundle_identifier."
