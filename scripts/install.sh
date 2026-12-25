#!/usr/bin/env bash
set -e

echo "✨ Dreamy Toolkit - Easy 1-Line Installer"
echo "=================================================="

if ! command -v node >/dev/null 2>&1; then
    echo "❌ Error: Node.js is not installed. Please install Node.js (>=20) from https://nodejs.org/"
    exit 1
fi

node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || { echo "Node.js >=20 required; upgrade from https://nodejs.org/"; exit 1; }

TARGET="${1:-.}"
PRESET="${2:-dreamy-project}"
HOOKS="${3:-off}"
RUNTIME="${4:-}"

EXTRA_ARGS=()
if [ -n "$RUNTIME" ]; then
    EXTRA_ARGS+=(--runtime "$RUNTIME")
fi

echo "🚀 Installing Dreamy Toolkit (Target: $TARGET, Preset: $PRESET${RUNTIME:+, Runtime: $RUNTIME})..."
npx --yes github:Dreamy-Game-Foundation/dreamy-codex-toolkit#main install --target "$TARGET" --preset "$PRESET" --hooks "$HOOKS" "${EXTRA_ARGS[@]}"

echo ""
echo "✅ Installation finished successfully!"
echo "📄 Diagnostic health check:"
npx --yes github:Dreamy-Game-Foundation/dreamy-codex-toolkit#main doctor --target "$TARGET" "${EXTRA_ARGS[@]}"
