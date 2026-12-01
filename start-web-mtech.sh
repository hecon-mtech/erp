#!/bin/sh
set -eu

cd "$(dirname "$0")/web"
case "${1:-}" in
  '') mode=dev ;;
  --demo) mode=dev:demo ;;
  *) echo "사용법: $0 [--demo]" >&2; exit 2 ;;
esac
[ "$#" -le 1 ] || { echo "사용법: $0 [--demo]" >&2; exit 2; }

sh ../scripts/check-dependencies.sh

if ! node --env-file-if-exists=.env -e 'process.exit(process.env.OPENAI_API_KEY?.trim() ? 0 : 1)'; then
  echo "업무 채팅을 사용하려면 web/.env에 OPENAI_API_KEY를 설정하세요. 설정 방법은 README.md에 있습니다."
fi
if [ "$mode" = dev:demo ]; then
  exec npm run dev:demo
fi
exec npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
