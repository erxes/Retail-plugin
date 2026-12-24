#!/usr/bin/env bash
# Tests the iPad app, with the till's build (pos/ui/dist) in it, on one of Xcode's iPad simulators.
set -euo pipefail
cd "$(dirname "$0")"

# `xcode-select` may point at the command-line tools alone, which have no simulators.
export DEVELOPER_DIR=${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}

devices=$(xcrun simctl list devices available)
ipad=$(sed -nE '/^ *iPad.*\(([0-9A-F-]{36})\).*/{s//\1/p;q;}' <<< "$devices")
[ -n "$ipad" ] || {
  echo "Xcode has no iPad simulator. Add one in Window › Devices and Simulators." >&2
  exit 1
}

CAP_TELEMETRY_DISABLED=1 node_modules/.bin/cap sync ios
xcodebuild test -project ios/App/App.xcodeproj -scheme App -destination "platform=iOS Simulator,id=$ipad" \
  -derivedDataPath ios/App/build -test-timeouts-enabled YES -default-test-execution-time-allowance 180 \
  CODE_SIGNING_ALLOWED=NO -quiet
echo "The iPad app's tests passed."
