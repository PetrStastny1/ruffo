#!/usr/bin/env bash
# Rebuilds public/models/coast-kit.glb from tools/blender/coast_kit.py.
# Needs Python 3.13 with Blender's module: python3 -m venv /opt/bpy && /opt/bpy/bin/pip install bpy==5.3.1
set -euo pipefail
cd "$(dirname "$0")/../.."
raw=$(mktemp -d)/coast-kit.glb
"${BPY_PYTHON:-/opt/bpy/bin/python}" tools/blender/coast_kit.py "$raw" | grep 'faces in the kit'
npx --yes @gltf-transform/cli@4 meshopt "$raw" public/models/coast-kit.glb | tail -1
