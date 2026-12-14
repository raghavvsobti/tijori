#!/bin/sh
# Starts the Tijori server with whatever Node this Mac has. The Claude app does not load the shell's PATH,
# so Node installed through nvm or Homebrew is looked for directly.
here="$(cd "$(dirname "$0")" && pwd)"
for n in "$(command -v node 2>/dev/null)" /opt/homebrew/bin/node /usr/local/bin/node $(ls -d "$HOME"/.nvm/versions/node/v*/bin/node 2>/dev/null | sort -V | tail -1) /usr/bin/node; do
  if [ -n "$n" ] && [ -x "$n" ]; then exec "$n" "$here/tijori-mcp.mjs"; fi
done
echo "[tijori] Node.js 20 or newer is needed. Install it from https://nodejs.org and restart Claude." >&2
exit 1
