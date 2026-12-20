#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET_DIR="${1:-$HOME/.gemini/config/plugins/trailboard}"

if [[ ! -f "$REPO_ROOT/dist/server.mjs" || ! -f "$REPO_ROOT/dist/index.html" || ! -f "$REPO_ROOT/sidecars/board/main.mjs" ]]; then
  echo "Error: build outputs not found. Run 'npm run build' first." >&2
  exit 1
fi

mkdir -p "$TARGET_DIR/dist" "$TARGET_DIR/sidecars/board" "$TARGET_DIR/assets" "$TARGET_DIR/skills/trailboard/references" "$TARGET_DIR/apps-script"
cp "$REPO_ROOT/plugin.json" "$REPO_ROOT/mcp_config.json" "$REPO_ROOT/README.md" "$REPO_ROOT/README.zh-CN.md" "$REPO_ROOT/LICENSE" "$TARGET_DIR/"
cp "$REPO_ROOT/dist/server.mjs" "$REPO_ROOT/dist/index.html" "$TARGET_DIR/dist/"
cp "$REPO_ROOT/sidecars/board/sidecar.json" "$REPO_ROOT/sidecars/board/main.mjs" "$TARGET_DIR/sidecars/board/"
cp "$REPO_ROOT/assets/logo.svg" "$TARGET_DIR/assets/"
cp "$REPO_ROOT/skills/trailboard/SKILL.md" "$TARGET_DIR/skills/trailboard/"
cp "$REPO_ROOT/skills/trailboard/references/product.md" "$TARGET_DIR/skills/trailboard/references/"
cp "$REPO_ROOT/apps-script/Code.gs" "$REPO_ROOT/apps-script/DEPLOY_GUIDE.md" "$TARGET_DIR/apps-script/"

echo "Installed Trailboard plugin to: $TARGET_DIR"
