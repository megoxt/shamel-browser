import json, os, pathlib, plistlib, subprocess, sys, tempfile, zipfile

ipa = pathlib.Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as temporary:
    with zipfile.ZipFile(ipa) as archive:
        archive.extractall(temporary)
    apps = list(pathlib.Path(temporary).glob('Payload/*.app'))
    if len(apps) != 1: raise SystemExit('IPA does not contain exactly one app')
    app = apps[0]
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    if not (app / 'embedded.mobileprovision').is_file(): raise SystemExit('Missing provisioning profile')
    plist = plistlib.loads((app / 'Info.plist').read_bytes())
    if plist['CFBundleIdentifier'] != os.environ['IOS_BUNDLE_IDENTIFIER']: raise SystemExit('Bundle ID mismatch')
    print('Verified: signed IPA, embedded profile and expected bundle identifier.')
