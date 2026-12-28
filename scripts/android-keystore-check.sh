#!/usr/bin/env bash
# Checks the signing secrets before the long Android build, so a wrong one stops the run in seconds with a plain message.
# Reads KS_B64, KS_PASS, KS_ALIAS from the environment and never prints them. With none set, a throw-away key will be used.
set -uo pipefail

fail() { echo "::error::$1"; exit 1; }

if [ -z "${KS_B64:-}${KS_PASS:-}${KS_ALIAS:-}" ]; then
  echo "::notice::No signing secrets: the APK will be signed with a throw-away key and cannot update an installed app."
  exit 0
fi
[ -n "${KS_B64:-}" ] || fail "ANDROID_KEYSTORE_BASE64 is empty or missing."
[ -n "${KS_PASS:-}" ] || fail "ANDROID_KEYSTORE_PASSWORD is empty or missing."
[ -n "${KS_ALIAS:-}" ] || fail "ANDROID_KEY_ALIAS is empty or missing."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
printf '%s' "$KS_B64" | tr -d '[:space:]' | base64 -d > "$tmp/ks" 2>/dev/null ||
  fail "ANDROID_KEYSTORE_BASE64 is not valid base64: paste the whole content of the .b64 file again."
keytool -list -keystore "$tmp/ks" -storepass:env KS_PASS > "$tmp/out" 2>&1 || {
  if grep -qi 'password was incorrect' "$tmp/out"; then fail "ANDROID_KEYSTORE_PASSWORD does not open the keystore."; fi
  fail "ANDROID_KEYSTORE_BASE64 is not a complete keystore: paste the whole content of the .b64 file again."
}
keytool -list -keystore "$tmp/ks" -storepass:env KS_PASS -alias "$KS_ALIAS" > /dev/null 2>&1 ||
  fail "ANDROID_KEY_ALIAS is not a key of this keystore (the guide uses: dadepira)."
echo "Signing secrets are usable."
