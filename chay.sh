#!/bin/sh
# Chạy máy chủ quay số trên macOS/Linux
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Chưa cài Node.js. Tải bản LTS tại https://nodejs.org rồi chạy lại."
  exit 1
fi
exec node --no-warnings server.js
