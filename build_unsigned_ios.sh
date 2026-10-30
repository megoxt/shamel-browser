#!/bin/bash
set -euo pipefail
set +x

mkdir -p build

workspace_path="$(find ios -maxdepth 1 -name '*.xcworkspace' -print -quit)"
project_path="$(find ios -maxdepth 1 -name '*.xcodeproj' -print -quit)"

if [[ -z "$workspace_path" || -z "$project_path" ]]; then
  echo "The generated iOS workspace or project is missing." >&2
  exit 1
fi

scheme_name="$(basename "$project_path" .xcodeproj)"
derived_data="$PWD/build/device-derived-data"

echo "Building scheme $scheme_name for a physical iOS device without code signing."
xcodebuild \
  -workspace "$workspace_path" \
  -scheme "$scheme_name" \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -derivedDataPath "$derived_data" \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY='' \
  build 2>&1 | tee build/device-build.log

app_path="$(find "$derived_data/Build/Products/Release-iphoneos" -maxdepth 1 -type d -name '*.app' -print -quit)"
if [[ -z "$app_path" ]]; then
  echo "No Release-iphoneos application bundle was produced." >&2
  exit 1
fi

executable_name="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app_path/Info.plist")"
executable_path="$app_path/$executable_name"
if [[ ! -f "$executable_path" ]]; then
  echo "The application executable declared by Info.plist is missing." >&2
  exit 1
fi

architectures="$(xcrun lipo -archs "$executable_path")"
if [[ " $architectures " != *" arm64 "* ]]; then
  echo "The physical-device arm64 slice is missing: $architectures" >&2
  exit 1
fi

platform_name="$(/usr/libexec/PlistBuddy -c 'Print :DTPlatformName' "$app_path/Info.plist")"
app_version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app_path/Info.plist")"
if [[ "$platform_name" != "iphoneos" ]]; then
  echo "Unexpected platform '$platform_name'; refusing to package a Simulator build." >&2
  exit 1
fi

if ! xcrun vtool -show-build "$executable_path" | grep -Eq 'platform[[:space:]]+IOS$'; then
  echo "The Mach-O executable does not declare the physical iOS platform." >&2
  xcrun vtool -show-build "$executable_path" >&2 || true
  exit 1
fi

package_root="$PWD/build/unsigned-package"
rm -rf "$package_root"
mkdir -p "$package_root/Payload"
ditto "$app_path" "$package_root/Payload/Shamel.app"

# ESign will apply a new identity and provisioning profile. Do not ship stale
# signatures or profiles from any nested bundle in this unsigned package.
find "$package_root/Payload" -type d -name '_CodeSignature' -prune -exec rm -rf {} +
find "$package_root/Payload" -type f -name 'embedded.mobileprovision' -delete
xattr -cr "$package_root/Payload/Shamel.app"

ipa_filename="Shamel-v${app_version}.ipa"
ipa_path="$PWD/build/$ipa_filename"
rm -f "$ipa_path"
(
  cd "$package_root"
  /usr/bin/zip -qry "$ipa_path" Payload
)

unzip -t "$ipa_path" >/dev/null

if unzip -Z1 "$ipa_path" | grep -Eq '(^|/)(_CodeSignature/|embedded\.mobileprovision$)'; then
  echo "The IPA still contains signing material." >&2
  exit 1
fi

bundle_identifier="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app_path/Info.plist")"
minimum_ios="$(/usr/libexec/PlistBuddy -c 'Print :MinimumOSVersion' "$app_path/Info.plist")"
sha256="$(shasum -a 256 "$ipa_path" | awk '{print $1}')"

{
  echo "IPA: $ipa_filename"
  echo "Version: $app_version"
  echo "Bundle identifier: $bundle_identifier"
  echo "Platform: $platform_name"
  echo "Architectures: $architectures"
  echo "Minimum iOS: $minimum_ios"
  echo "Code signature: absent (intended for re-signing)"
  echo "Embedded provisioning profile: absent"
  echo "SHA-256: $sha256"
} | tee build/unsigned-verification.txt

printf '%s  %s\n' "$sha256" "$ipa_filename" > "build/${ipa_filename}.sha256"
