#!/bin/bash
set -euo pipefail
set +x
: "${IOS_CERTIFICATE_P12_BASE64:?Add IOS_CERTIFICATE_P12_BASE64 as a repository Actions secret}"
: "${IOS_PROVISION_PROFILE_BASE64:?Add IOS_PROVISION_PROFILE_BASE64 as a repository Actions secret}"
: "${IOS_CERTIFICATE_PASSWORD?Add IOS_CERTIFICATE_PASSWORD as a repository Actions secret (can be empty)}"
: "${RUNNER_TEMP:?}"
umask 077
signing_dir="$RUNNER_TEMP/shamel-signing"
mkdir -p "$signing_dir"
export SHAMEL_SIGNING_DIR="$signing_dir"
python3 - <<'PY'
import base64, os, pathlib
root = pathlib.Path(os.environ['SHAMEL_SIGNING_DIR'])
for key, name in [('IOS_CERTIFICATE_P12_BASE64', 'certificate.p12'), ('IOS_PROVISION_PROFILE_BASE64', 'profile.mobileprovision')]:
    (root / name).write_bytes(base64.b64decode(os.environ[key], validate=True))
PY
python3 validate_signing.py --profile "$signing_dir/profile.mobileprovision" --certificate "$signing_dir/certificate.p12" --bundle "$IOS_BUNDLE_IDENTIFIER" --output "$signing_dir/metadata.json"
keychain_password="$(openssl rand -hex 32)"
printf '::add-mask::%s\n' "$keychain_password"
keychain_path="$signing_dir/signing.keychain-db"
security create-keychain -p "$keychain_password" "$keychain_path"
security set-keychain-settings -lut 21600 "$keychain_path"
security unlock-keychain -p "$keychain_password" "$keychain_path"
security import "$signing_dir/certificate.p12" -P "$IOS_CERTIFICATE_PASSWORD" -A -t cert -f pkcs12 -k "$keychain_path" > /dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -k "$keychain_password" "$keychain_path" > /dev/null
security list-keychains -d user -s "$keychain_path" "$HOME/Library/Keychains/login.keychain-db"
profile_uuid="$(python3 -c 'import json,os; print(json.load(open(os.environ["SHAMEL_SIGNING_DIR"]+"/metadata.json"))["profile_uuid"])')"
mkdir -p "$HOME/Library/MobileDevice/Provisioning Profiles" "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
cp "$signing_dir/profile.mobileprovision" "$HOME/Library/MobileDevice/Provisioning Profiles/$profile_uuid.mobileprovision"
cp "$signing_dir/profile.mobileprovision" "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/$profile_uuid.mobileprovision"
python3 - <<'PY'
import json, os, pathlib, plistlib
root = pathlib.Path(os.environ['SHAMEL_SIGNING_DIR'])
meta = json.loads((root/'metadata.json').read_text())
settings = {'method': meta['method'], 'teamID': meta['team'], 'signingStyle': 'manual',
 'signingCertificate': meta['certificate_sha1'], 'provisioningProfiles': {meta['bundle']: meta['profile_uuid']},
 'stripSwiftSymbols': True, 'manageAppVersionAndBuildNumber': False}
(root/'ExportOptions.plist').write_bytes(plistlib.dumps(settings))
with open(os.environ['GITHUB_ENV'], 'a') as output:
    output.write(f"SHAMEL_SIGNING_DIR={root}\nIOS_TEAM_ID={meta['team']}\nIOS_PROFILE_UUID={meta['profile_uuid']}\nIOS_SIGN_IDENTITY={meta['certificate_sha1']}\n")
PY
