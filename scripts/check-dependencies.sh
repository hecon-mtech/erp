#!/bin/sh
set -eu
if ! command -v node >/dev/null || ! node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  process.exit(major > 24 || (major === 24 && minor >= 22) ? 0 : 1);
'; then
  echo "Node.js 24.22 이상을 설치한 후 다시 실행하세요." >&2
  exit 1
fi
command -v npm >/dev/null || { echo "Node.js와 함께 제공되는 npm이 필요합니다." >&2; exit 1; }
[ -f package-lock.json ] || { echo "package-lock.json을 찾을 수 없습니다." >&2; exit 1; }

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
  echo "잠금 파일에 맞춰 프로젝트 의존성을 설치합니다."
  npm ci --include=dev
fi
