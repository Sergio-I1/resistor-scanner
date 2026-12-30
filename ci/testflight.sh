#!/bin/bash
# Builds the iPhone app and uploads it to TestFlight. Run by GitHub Actions on a Mac.
# Needs: APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (the Apple secrets) and BUILD (a number that goes up).
# With no secrets it only checks that the app compiles.
set -eo pipefail
BUNDLE=io.github.sergioi1.ohmsnap
TMP="${RUNNER_TEMP:-/tmp}"
t(){ printf '%s' "$1" | tr -d '[:space:]'; }
TEAM=$(t "$APPLE_TEAM_ID"); KID=$(t "$ASC_KEY_ID"); ISS=$(t "$ASC_ISSUER_ID"); P8="$ASC_KEY_P8"
for v in "$TEAM" "$KID" "$ISS"; do [ -n "$v" ] && echo "::add-mask::$v"; done
UPLOAD=yes
if [ -z "$TEAM$KID$ISS$P8" ]; then echo "::warning::No Apple secrets yet: checking that the app compiles, not uploading."; UPLOAD=no
else
  bad=""
  [ ${#TEAM} -eq 10 ] || bad="$bad APPLE_TEAM_ID(should be 10 characters, is ${#TEAM})"
  [ ${#KID} -eq 10 ] || bad="$bad ASC_KEY_ID(should be 10 characters, is ${#KID})"
  [ ${#ISS} -eq 36 ] || bad="$bad ASC_ISSUER_ID(should be 36 characters, is ${#ISS})"
  [ -n "$P8" ] || bad="$bad ASC_KEY_P8(empty)"
  if [ -n "$bad" ]; then echo "::error::Check these secrets:$bad"; exit 1; fi
fi

xcodebuild -version
npm ci
npm test
npx cap sync ios

if [ "$UPLOAD" = yes ]; then
  mkdir -p "$TMP/keys"
  # Rebuild a clean .p8 no matter how it was pasted.
  printf '%s' "$P8" | python3 -c '
import sys,re,textwrap
body=re.sub(r"[^A-Za-z0-9+/=]","",re.sub(r"-----(BEGIN|END)[^-]*-----","",sys.stdin.read()))
if len(body)<100: sys.exit("ASC_KEY_P8 looks too short. Paste the whole AuthKey_XXXX.p8 file.")
open(sys.argv[1],"w").write("-----BEGIN PRIVATE KEY-----\n"+"\n".join(textwrap.wrap(body,64))+"\n-----END PRIVATE KEY-----\n")
' "$TMP/keys/AuthKey.p8"
  chmod 600 "$TMP/keys/AuthKey.p8"
  trap 'rm -rf "$TMP/keys"' EXIT
fi

echo "== Archive (unsigned; signing happens at upload)"
xcodebuild archive -project ios/App/App.xcodeproj -scheme App -configuration Release -destination "generic/platform=iOS" \
  -archivePath "$TMP/OhmSnap.xcarchive" DEVELOPMENT_TEAM="$TEAM" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CURRENT_PROJECT_VERSION="$BUILD" \
  | tee "$TMP/archive.log" | grep -E "error:|ARCHIVE (SUCCEEDED|FAILED)" || true
test -d "$TMP/OhmSnap.xcarchive" || { echo "::error::Archive failed"; tail -60 "$TMP/archive.log"; exit 1; }
[ "$UPLOAD" = yes ] || { echo "Compiled fine. Not uploaded (no secrets)."; exit 0; }

echo "== Check that App Store Connect has this app"
python3 -m pip install --quiet --break-system-packages pyjwt cryptography 2>/dev/null || python3 -m pip install --quiet pyjwt cryptography
KID="$KID" ISS="$ISS" KEYFILE="$TMP/keys/AuthKey.p8" BUNDLE="$BUNDLE" python3 - <<'PY'
import jwt,time,os,urllib.request,json,sys
key=open(os.environ["KEYFILE"]).read()
tok=jwt.encode({"iss":os.environ["ISS"],"iat":int(time.time()),"exp":int(time.time())+600,"aud":"appstoreconnect-v1"},key,algorithm="ES256",headers={"kid":os.environ["KID"],"typ":"JWT"})
req=urllib.request.Request("https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]="+os.environ["BUNDLE"],headers={"Authorization":"Bearer "+tok})
try:
    d=json.load(urllib.request.urlopen(req))
    if not d.get("data"): sys.exit("::error::Key works, but no App Store Connect app uses "+os.environ["BUNDLE"]+" yet. Make it there first (Apps, +, New App).")
    print("Apple accepted the key and the app exists.")
except urllib.error.HTTPError as e:
    sys.exit("::error::"+{401:"Apple rejected the key.",403:"The key works but its role is too low."}.get(e.code,"HTTP "+str(e.code)))
PY

echo "== Sign and upload"
sed "s/__TEAM_ID__/$TEAM/" ios/ci/ExportOptions.plist > "$TMP/ExportOptions.plist"
xcodebuild -exportArchive -archivePath "$TMP/OhmSnap.xcarchive" -exportOptionsPlist "$TMP/ExportOptions.plist" -exportPath "$TMP/export" \
  -allowProvisioningUpdates -authenticationKeyPath "$TMP/keys/AuthKey.p8" -authenticationKeyID "$KID" -authenticationKeyIssuerID "$ISS" | tee "$TMP/export.log" | tail -25
echo "Uploaded build $BUILD. It shows up in App Store Connect after Apple finishes processing (usually 5 to 20 minutes)."
