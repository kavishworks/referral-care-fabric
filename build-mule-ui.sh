#!/bin/zsh
# Build the static SPA and copy it into the referral-care-ui-host Mule app.
# The /api/* route handlers can't be statically exported, so they're moved
# aside during the build (Mule serves those paths as BFF proxy flows instead).
set -e
R="/Users/kavishkumar.sharma/codal-referral-fabric"
MULE_UI="/Users/kavishkumar.sharma/AnypointStudio/studio-workspace_7.23/referral-care-ui-host/src/main/resources/ui"
cd "$R"

echo "→ moving app/api aside for static export"
mkdir -p _api_backup
[ -d app/api ] && mv app/api _api_backup/api || true

echo "→ next build (static export)"
BUILD_TARGET=export ./node_modules/.bin/next build

echo "→ restoring app/api for local dev"
[ -d _api_backup/api ] && mv _api_backup/api app/api || true
rmdir _api_backup 2>/dev/null || true

echo "→ syncing out/ → Mule app resources/ui"
rm -rf "$MULE_UI"
mkdir -p "$MULE_UI"
cp -R out/. "$MULE_UI/"

echo "✓ done. $(find "$MULE_UI" -type f | wc -l | tr -d ' ') files in $MULE_UI"
