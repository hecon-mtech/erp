#!/bin/sh
set -eu

cd "$(dirname "$0")/web"
case "${1:-}" in
  '') mode=dev ;;
  --demo) mode=dev:demo ;;
  *) echo "사용법: $0 [--demo]" >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo "사용법: $0 [--demo]" >&2; exit 2; }

if ! command -v node >/dev/null || ! node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  process.exit(major > 24 || (major === 24 && minor >= 22) ? 0 : 1);
'; then
  echo "Node.js 24.22 이상을 설치한 후 다시 실행하세요." >&2
  exit 1
fi
command -v npm >/dev/null || { echo "Node.js와 함께 제공되는 npm이 필요합니다." >&2; exit 1; }
[ -f package-lock.json ] || { echo "web/package-lock.json을 찾을 수 없습니다." >&2; exit 1; }

# npm's installed lock omits optional packages for other operating systems.
if ! node --input-type=commonjs - <<'JS'
const fs = require('node:fs');
if (!fs.existsSync('node_modules/.package-lock.json')) process.exit(1);
const installed = require('./node_modules/.package-lock.json').packages;
const locked = require('./package-lock.json').packages;
for (const [path, expected] of Object.entries(locked)) {
  if (!path) continue;
  const actual = installed[path];
  if (!actual && expected.optional) continue;
  if (!actual || actual.version !== expected.version || actual.integrity !== expected.integrity) process.exit(1);
}
if (Object.keys(installed).some(path => !locked[path])) process.exit(1);
JS
then
  install=yes
elif ! npm ls --all --include=dev >/dev/null 2>&1; then
  install=yes
else
  install=no
fi
if [ "$install" = yes ]; then
  echo "잠금 파일에 맞춰 웹 의존성을 설치합니다."
  npm ci --include=dev
fi

if ! node --env-file-if-exists=.env -e 'process.exit(process.env.OPENAI_API_KEY?.trim() ? 0 : 1)'; then
  echo "업무 채팅을 사용하려면 web/.env에 OPENAI_API_KEY를 설정하세요. 설정 방법은 README.md에 있습니다."
fi
if [ "$mode" = dev:demo ]; then
  exec npm run dev:demo
fi
exec npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
