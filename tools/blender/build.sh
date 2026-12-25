#!/usr/bin/env bash
# Rebuilds public/models/coast-kit.glb, worlds-kit.glb and accessories.glb from the scripts in this folder.
# Needs Python 3.13 with Blender's module: python3 -m venv /opt/bpy && /opt/bpy/bin/pip install bpy==5.3.1
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=$(mktemp -d)
for pair in coast_kit:coast-kit worlds_kit:worlds-kit accessories:accessories; do
  file=${pair#*:}
  "${BPY_PYTHON:-/opt/bpy/bin/python}" "tools/blender/${pair%%:*}.py" "$raw/$file.glb" | grep 'pieces,'
  npx --yes @gltf-transform/cli@4 meshopt "$raw/$file.glb" "public/models/$file.glb" | tail -1
done
