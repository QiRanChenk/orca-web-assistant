#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
unset NODE_OPTIONS NODE_PATH
node --test tests/*.test.cjs
for f in service/web/*.js; do node --check "$f"; done
if [[ $(uname -s) == Darwin ]]; then
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  swiftc -swift-version 5 mac/{Homepage,Runtime}.swift tests/MenuTests.swift -o "$tmp/MenuTests"
  "$tmp/MenuTests" "$(command -v node)" "$PWD/tests/child.cjs"
fi
