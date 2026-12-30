#!/bin/bash
# Builds the app for a simulated iPhone, opens it, and prints a small picture of the screen into the log.
set -eo pipefail
npm ci && npx cap sync ios
mkdir -p out
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath dd CODE_SIGNING_ALLOWED=NO build > out/build.log 2>&1 || { tail -40 out/build.log; exit 1; }
ID=$(xcrun simctl list devices available -j | python3 -c "import json,sys;d=json.load(sys.stdin)['devices'];print([x['udid'] for k,v in sorted(d.items()) if 'iOS' in k for x in v if __import__('re').fullmatch(r'iPhone \d+( Pro)?',x['name'])][-1])")
xcrun simctl boot "$ID"; xcrun simctl bootstatus "$ID" -b >/dev/null
APP=$(ls -d dd/Build/Products/Debug-iphonesimulator/*.app | head -1)
xcrun simctl install "$ID" "$APP"; sleep 8
xcrun simctl privacy "$ID" grant camera io.github.sergioi1.ohmsnap || true
xcrun simctl launch --stdout="$PWD/out/console.log" --stderr="$PWD/out/err.log" "$ID" io.github.sergioi1.ohmsnap || echo LAUNCH_FAILED
sleep 25
echo "RUNNING: $(xcrun simctl spawn "$ID" launchctl list | grep -c sergioi1.ohmsnap || true)"
xcrun simctl io "$ID" screenshot out/home.png
sips -Z 900 -s format jpeg -s formatOptions 50 out/home.png --out out/home.jpg >/dev/null
echo IMGSTART; base64 -i out/home.jpg | fold -w 200; echo IMGEND
echo CONSOLE; cat out/console.log out/err.log | cut -c1-300 | head -60
echo CRASH; for f in $(ls -t ~/Library/Logs/DiagnosticReports/*.ips 2>/dev/null | head -2); do echo "$f"; head -c 4000 "$f"; done
