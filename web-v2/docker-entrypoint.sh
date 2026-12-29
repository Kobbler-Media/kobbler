#!/bin/sh
set -e

# node_modules is a named volume that outlives builds, so it may be behind package.json.
npm install --prefer-offline --no-audit --package-lock=false 2>/dev/null || npm install --package-lock=false

exec "$@"
