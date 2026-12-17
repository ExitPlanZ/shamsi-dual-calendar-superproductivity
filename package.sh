#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

node scripts/build-plugins.mjs
node scripts/build-themes.mjs

echo ""
echo "Plugin archive contents:"
unzip -l dist/plugins/shamsi-dual-calendar.zip

echo ""
echo "Theme output:"
ls -lh dist/themes/
