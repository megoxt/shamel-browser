"""Validate a signing pair without printing private keys, passwords, UDIDs or profile contents."""
import argparse
import datetime as dt
import fnmatch
import hashlib
import json
import os
import pathlib
import plistlib
import re
import subprocess
import sys

def run(args):
    result = subprocess.run(args, capture_output=True)
    if result.returncode:
        raise ValueError('تعذر فك ملف التوقيع. تحقق من كلمة مرور P12 وصلاحية الملفات.')
    return result.stdout

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--profile', required=True)
    parser.add_argument('--certificate', required=True)
    parser.add_argument('--bundle', required=True)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.-]+', args.bundle):
        raise ValueError('معرف التطبيق غير صالح.')
    profile = plistlib.loads(run(['security', 'cms', '-D', '-i', args.profile]))
    expiry = profile['ExpirationDate'].replace(tzinfo=dt.timezone.utc)
    if expiry <= dt.datetime.now(dt.timezone.utc):
        raise ValueError('انتهت صلاحية ملف Provisioning.')
    certificate_args = ['openssl', 'pkcs12', '-in', args.certificate, '-clcerts', '-nokeys', '-passin', 'env:IOS_CERTIFICATE_PASSWORD']
    try:
        pem = run(certificate_args)
    except ValueError:
        pem = run(certificate_args + ['-legacy'])
    cert = subprocess.run(['openssl', 'x509', '-outform', 'DER'], input=pem, capture_output=True, check=True).stdout
    status = subprocess.run(['openssl', 'x509', '-checkend', '0', '-noout'], input=pem, capture_output=True)
    if status.returncode:
        raise ValueError('انتهت صلاحية شهادة التوقيع.')
    if not any(hashlib.sha256(value).digest() == hashlib.sha256(cert).digest() for value in profile.get('DeveloperCertificates', [])):
        raise ValueError('شهادة P12 لا تطابق أي شهادة في ملف Provisioning.')
    team = profile['TeamIdentifier'][0]
    if not re.fullmatch(r'[A-Z0-9]{10}', team) or not re.fullmatch(r'[A-Fa-f0-9-]{36}', profile['UUID']):
        raise ValueError('صيغة فريق Apple أو معرف الملف غير صالحة.')
    entitlements = profile['Entitlements']
    app_id = entitlements.get('application-identifier', '')
    prefix, _, allowed_bundle = app_id.partition('.')
    if prefix not in profile.get('ApplicationIdentifierPrefix', []) or not fnmatch.fnmatchcase(args.bundle, allowed_bundle):
        raise ValueError('معرف التطبيق لا يطابق ملف Provisioning. غيّر IOS_BUNDLE_IDENTIFIER إلى المعرف المناسب.')
    if entitlements.get('com.apple.developer.team-identifier') != team:
        raise ValueError('فريق Apple في الملف غير متسق.')
    devices = profile.get('ProvisionedDevices', [])
    if profile.get('ProvisionsAllDevices'):
        method = 'enterprise'
    elif devices:
        udid = os.environ.get('IOS_DEVICE_UDID', '').strip()
        if not udid or udid not in devices:
            raise ValueError('أضف IOS_DEVICE_UDID الصحيح؛ الجهاز غير موجود في الملف أو لم يتم تقديمه للتحقق.')
        method = 'debugging' if entitlements.get('get-task-allow') else 'release-testing'
    else:
        raise ValueError('هذا ملف App Store؛ لا ينتج تثبيتًا مباشرًا على الآيفون. يلزم Ad Hoc أو Development أو Enterprise صالح.')
    metadata = {'team': team, 'profile_uuid': profile['UUID'], 'method': method, 'bundle': args.bundle,
                'certificate_sha1': hashlib.sha1(cert).hexdigest().upper()}
    output = pathlib.Path(args.output)
    output.write_text(json.dumps(metadata))
    output.chmod(0o600)
    print('نجح التحقق من تطابق الشهادة والملف ومعرف التطبيق وصلاحية التثبيت.')

if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Never print subprocess output: it may contain credential material.
        print(f'::error::{exc if isinstance(exc, ValueError) else "فشل التحقق من ملفات التوقيع."}', file=sys.stderr)
        sys.exit(1)
