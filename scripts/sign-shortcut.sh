#!/bin/sh
# Sign the share-sheet Shortcut so iOS will import it. Run on a Mac, from the repo root:
#
#   scripts/sign-shortcut.sh
#
# then mount packages/web/public/shortcut/mysium-finance.shortcut into the web container
# (FINANCE_SHORTCUT_PATH). The file carries no
# token: the Shortcut asks for one on import. `--mode anyone` lets it be opened from a
# link rather than only by people in your contacts.
set -eu
dir="$(cd "$(dirname "$0")/.." && pwd)/packages/web/public/shortcut"
command -v shortcuts >/dev/null || { echo "needs macOS (the shortcuts CLI)" >&2; exit 1; }
cp "$dir/mysium-finance.unsigned.plist" "$dir/mysium-finance.unsigned.shortcut"
shortcuts sign --mode anyone --input "$dir/mysium-finance.unsigned.shortcut" --output "$dir/mysium-finance.shortcut"
rm "$dir/mysium-finance.unsigned.shortcut"
echo "signed: $dir/mysium-finance.shortcut — mount it at FINANCE_SHORTCUT_PATH"
