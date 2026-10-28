#!/bin/bash
set -euo pipefail
mkdir -p build/evidence
workspace_path="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
project_path="$(find ios -maxdepth 1 -name '*.xcodeproj' -print -quit)"
scheme_name="$(basename "$project_path" .xcodeproj)"
xcodebuild -workspace "$workspace_path" -scheme "$scheme_name" -configuration Release -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build/simulator \
  CODE_SIGNING_ALLOWED=NO build > build/simulator.log 2>&1
device_id="$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin)["devices"]; print(next(x["udid"] for runtime,devices in d.items() if "iOS" in runtime for x in devices if "iPhone" in x["name"]))')"
xcrun simctl boot "$device_id" || true
xcrun simctl bootstatus "$device_id" -b
app_path="$(find build/simulator/Build/Products/Release-iphonesimulator -maxdepth 1 -name '*.app' -print -quit)"
xcrun simctl install "$device_id" "$app_path"
python3 fixture_server.py &
fixture_pid=$!
trap 'kill "$fixture_pid" 2>/dev/null || true' EXIT
export PATH="$HOME/.maestro/bin:$PATH"
maestro --device "$device_id" test --format junit --output build/evidence/results.xml browser-flow.yaml
