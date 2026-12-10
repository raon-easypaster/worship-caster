#!/bin/bash
# 사진 설명서 PDF 만들기: docs/사용설명서.md + shots/ 화면 사진 → dist/WorshipCaster-manual-v<버전>.pdf
# 쓰는 법: bash tools/manual-pdf/make.sh [내보낼 PDF 경로]
# - 크롬(Google Chrome)이 필요합니다. 처음 한 번은 이 폴더에서 npm install 을 저절로 합니다.
# - 사진을 새로 찍었으면 shots/ 의 같은 이름 파일을 바꾸면 됩니다 (어느 사진이 어디 들어가는지는 build-pdf.js 의 INS).
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
VER="$(node -p "require('$ROOT/package.json').version")"
OUT="${1:-$ROOT/dist/WorshipCaster-manual-v$VER.pdf}"
mkdir -p "$(dirname "$OUT")"
[ -d "$HERE/node_modules" ] || (cd "$HERE" && npm install --silent)
cd "$HERE"
node build-pdf.js "$HERE" "$ROOT/docs/사용설명서.md" "$OUT" 2>&1 | grep -v CVDisplay || true
pkill -f "user-data-dir=$HERE/chrome" 2>/dev/null || true
[ -s "$OUT" ] && echo "✓ $OUT" || { echo "PDF를 만들지 못했습니다"; exit 1; }
