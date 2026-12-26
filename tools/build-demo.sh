#!/bin/sh
# Copies the hyadeOS desktop from a checkout of hyadeOSS/stable into demo/os/.
# The demo runs it in the browser: demo-sw.js plays the kernel (see demo/README.md).
#   sh tools/build-demo.sh /path/to/stable
set -eu
SRC="${1:-}"
[ -f "$SRC/desktop/com.hyadeos.desktop.html" ] || { echo "usage: sh tools/build-demo.sh /path/to/stable" >&2; exit 2; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$HERE/demo/os"
rm -rf "$OUT"
mkdir -p "$OUT"
cp -R "$SRC/desktop" "$OUT/desktop"
cp -R "$SRC/lockscreen" "$OUT/lockscreen"
cp -R "$SRC/splash" "$OUT/splash"
# not needed in the demo (big, or they need a real kernel)
rm -rf "$OUT/desktop/assets/vendor/monaco" "$OUT/desktop/assets/vendor/scramjet" \
  "$OUT/desktop/tv" "$OUT/desktop/fallback" "$OUT/desktop/assets/oobewp.png" \
  "$OUT/desktop/sw-test.html" "$OUT/desktop/sw-test-worker.js" "$OUT/desktop/sj-test.html"
cp "$SRC/LICENSE" "$OUT/LICENSE"
cp "$SRC/store-catalog.json" "$OUT/store-catalog.json"
VERSION="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$SRC/version.json" | head -1)"
printf '%s\n' "$VERSION" > "$OUT/VERSION"
# the date of the source commit, shown as the build date in About
git -C "$SRC" log -1 --format=%cI > "$OUT/BUILD_DATE" 2>/dev/null || rm -f "$OUT/BUILD_DATE"
echo "demo/os built from hyadeOS $VERSION: $(du -sh "$OUT" | cut -f1)"
