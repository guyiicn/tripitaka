#!/usr/bin/env bash
# Prepare third-party inputs locally; do not commit or redistribute them.
set -euo pipefail
cd "$(dirname "$0")/.."
apk=$(realpath "${1:?usage: prepare-local-build.sh /path/to/tripitaka-1.0.1.apk}")
printf '%s  %s\n' ee1438ee61f50ac7b16ad487f483133aab5f9e9a32cf8c58f7a19270a317793f "$apk" | sha256sum -c -
mkdir -p build/licenses resource-audit/extracted
unzip -oq "$apk" assets/db/tripitaka.db assets/web/reader.html 'assets/web/font/*.woff2' 'assets/web/plate/*' -d resource-audit/extracted
if [[ ! -d build/zstd/.git ]]; then
    git clone --depth 1 --branch v1.5.6 https://github.com/facebook/zstd.git build/zstd
fi
test "$(git -C build/zstd rev-parse HEAD)" = 794ea1b0afca0f020f4e57b6732332231fb23c70
(cd build/zstd/build/single_file_libs && ./create_single_file_decoder.sh)
cp ../../NOTICE.md ../../LICENSE build/licenses/
cp build/zstd/LICENSE build/licenses/zstd-LICENSE
"${PYTHON:-python3}" tools/prepare-assets.py
cp assets/bridge.js build/web/bridge.js
