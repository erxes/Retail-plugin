#!/usr/bin/env bash
# Builds dist/erxes-POS.apk around the till's build (pos/ui/dist).
set -euo pipefail
cd "$(dirname "$0")"

fail() {
  echo "$1" >&2
  exit 1
}

for page in index.html old-webview.html; do
  [ -f "../ui/dist/$page" ] ||
    fail "pos/ui/dist has no $page. Build the till first: pnpm --filter @retail/pos-ui build"
done

java=${JAVA_HOME:+$JAVA_HOME/bin/}java
jdk=$("$java" -XshowSettings:properties -version 2>&1 | sed -n 's/.*java\.specification\.version = //p') || true
[ "${jdk%%.*}" -ge 21 ] 2>/dev/null ||
  fail "Gradle needs JDK 21 or later, and ${JAVA_HOME:-the PATH} has ${jdk:-none}. Point JAVA_HOME at one."

sdk=${ANDROID_HOME:-$(sed -n 's/^sdk\.dir=//p' android/local.properties 2>/dev/null || true)}
[ -n "$sdk" ] && [ -d "$sdk" ] ||
  fail "There is no Android SDK${sdk:+ at $sdk}. Install its command-line tools and point ANDROID_HOME at it."

CAP_TELEMETRY_DISABLED=1 node_modules/.bin/cap sync android
android/gradlew -p android :app:assembleRelease

mkdir -p dist
cp android/app/build/outputs/apk/release/app-release.apk dist/erxes-POS.apk
echo "pos/mobile/dist/erxes-POS.apk is ready."

if [ -z "${POS_KEYSTORE_FILE:-}" ]; then
  echo "It is signed with this machine's debug key, so it is only for trying out: a build from another" \
    "machine will not install over it. A release needs POS_KEYSTORE_FILE, POS_KEYSTORE_PASSWORD," \
    "POS_KEY_ALIAS and POS_KEY_PASSWORD."
fi
