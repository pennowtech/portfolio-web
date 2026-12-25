#!/usr/bin/env bash
# Run inside the Codespace to register a dev-server port with Codespaces forwarding.
# Usage: ./codespace-forward-port.sh [port] [public|private]
set -euo pipefail

PORT="${1:-3000}"
VISIBILITY="${2:-public}"

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  echo "Invalid port: $PORT" >&2
  exit 2
fi
if [[ "$VISIBILITY" != public && "$VISIBILITY" != private ]]; then
  echo "Visibility must be 'public' or 'private'." >&2
  exit 2
fi

if ! command -v gh >/dev/null 2>&1; then
  echo "GitHub CLI (gh) is not installed in this Codespace." >&2
  exit 1
fi
if [[ -z "${CODESPACE_NAME:-}" ]]; then
  echo "CODESPACE_NAME is not set. Run this from a GitHub Codespace terminal." >&2
  exit 1
fi

# The server should already be listening; Codespaces CLI creates/registers the forward.
if ! gh cs ports forward "$PORT" -c "$CODESPACE_NAME"; then
  echo "Could not forward port $PORT. Confirm the dev server is listening, then check 'gh cs ports forward --help'." >&2
  exit 1
fi

gh cs ports visibility "$PORT:$VISIBILITY" -c "$CODESPACE_NAME"
gh cs ports -c "$CODESPACE_NAME" --json browseUrl,sourcePort,visibility
