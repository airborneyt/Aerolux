#!/bin/sh
# Emits one ambience-models.json manifest entry for a pack file.
# Usage:
#   scripts/model-pack-manifest.sh <file> <id> <name> <kind> <version> <arch> [description] [licence]
# Kinds: encoder-calibration | perception-encoder
# Then paste the JSON into the "models" array of ambience-models.json
# and attach both files to the GitHub Release (see
# src-tauri/src/ambience/docs/model-distribution.md).
set -eu

file=${1:?pack file}
id=${2:?model id}
name=${3:?display name}
kind=${4:?kind}
version=${5:?version}
arch=${6:?architecture}
description=${7:-}
licence=${8:-}

if command -v sha256sum >/dev/null 2>&1; then
  sha=$(sha256sum "$file" | awk '{print $1}')
elif command -v shasum >/dev/null 2>&1; then
  sha=$(shasum -a 256 "$file" | awk '{print $1}')
else
  echo "error: sha256sum or shasum required" >&2
  exit 1
fi
size=$(wc -c < "$file" | tr -d ' ')
base=$(basename "$file")

FILE=$base ID=$id NAME=$name KIND=$kind VERSION=$version ARCH=$arch \
DESC=$description LIC=$licence SHA=$sha SIZE=$size python3 - <<'PY'
import json, os
entry = {
    "id": os.environ["ID"],
    "name": os.environ["NAME"],
    "kind": os.environ["KIND"],
    "version": os.environ["VERSION"],
    "description": os.environ["DESC"],
    "licence": os.environ["LIC"],
    "file": os.environ["FILE"],
    "size_bytes": int(os.environ["SIZE"]),
    "sha256": os.environ["SHA"],
    "model_arch": os.environ["ARCH"],
    "perception_schema_version": 1,
    "measured_schema_version": 1,
    "dependencies": ["base-perception-v1"] if os.environ["KIND"] != "perception-encoder" else ["base-perception-v1", "base-mapping-v1"],
}
print(json.dumps(entry, indent=2))
PY
