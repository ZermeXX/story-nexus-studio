#!/usr/bin/env bash
# Local only: an explicit mock rclone executable is used, no credentials or external storage.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CHROMIUM_BIN:?Set an installed Chromium executable}"
: "${COVER_BLOMP_EVIDENCE:?Set an empty evidence directory}"
mkdir -p "$COVER_BLOMP_EVIDENCE"
BASE="$(realpath "$COVER_BLOMP_EVIDENCE")"
test -z "$(ls -A "$BASE")" || { echo "Evidence directory must be empty"; exit 1; }
mkdir -p "$BASE"/{mock-bin,remote,fixture/Histoviva_The_Voynich_Manuscript/Art,fixture/Histoviva_The_Voynich_Manuscript/Video/nested}
cp tests/fixtures/cover-blomp/rclone "$BASE/mock-bin/rclone"
chmod +x "$BASE/mock-bin/rclone"
printf 'png fixture' > "$BASE/fixture/Histoviva_The_Voynich_Manuscript/Art/a.png"
printf 'video fixture' > "$BASE/fixture/Histoviva_The_Voynich_Manuscript/Video/nested/b.mp4"
: > "$BASE/fixture/Histoviva_The_Voynich_Manuscript/Video/empty.txt"
export PATH="$BASE/mock-bin:$PATH" BLOMP_TEST_REMOTE="$BASE/remote"
export BLOMP_RCLONE_CONFIG=$'[blomp]\ntype = s3\nprovider = Other\n'
export NEXUS_BLOMP_ROOT=bucket/Histoviva NEXUS_BLOMP_FREE_LIMIT_BYTES=1000000
export NEXUS_QUOTA_DB="$BASE/quota.sqlite" NODE_ENV=production
export COVER_BLOMP_EVIDENCE="$BASE"
npm run build
node --import tsx server.ts > "$BASE/server.log" 2>&1 &
PID=$!
trap 'kill "$PID" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$PID"
python tests/browser-cover-blomp-target.py
