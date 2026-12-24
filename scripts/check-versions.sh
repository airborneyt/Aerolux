#!/bin/sh
# Fails if the app version drifted between its declarations.
# release.yml carries no literal version: its tagName/releaseName use the
# tauri-action __VERSION__ placeholder, which reads the version from
# tauri.conf.json at release time — verified below instead.
set -eu
cd "$(dirname "$0")/.."

pkg=$(python3 -c "import json;print(json.load(open('package.json'))['version'])")
cargo=$(grep -m1 '^version' src-tauri/Cargo.toml | sed 's/.*"\(.*\)".*/\1/')
tauri=$(python3 -c "import json;print(json.load(open('src-tauri/tauri.conf.json'))['version'])")
release=$(grep -E 'tagName:.*__VERSION__' .github/workflows/release.yml >/dev/null && echo "$tauri" || echo "missing-__VERSION__-placeholder")

fail=0
for pair in "Cargo.toml:$cargo" "tauri.conf.json:$tauri" "release.yml:$release"; do
  name=${pair%%:*}
  value=${pair#*:}
  if [ "$value" != "$pkg" ]; then
    echo "version mismatch: package.json=$pkg $name=$value" >&2
    fail=1
  fi
done
if [ "$fail" -eq 0 ]; then
  echo "versions agree: $pkg"
fi
exit $fail
