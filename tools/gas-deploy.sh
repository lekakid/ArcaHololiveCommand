#!/usr/bin/env bash
# Apps Script(gas/)를 올리고 유저스크립트가 쓰는 버전 배포(/exec)를 같은 주소로 갱신한다.
#   pnpm gas:deploy ["배포 설명"] [--no-check] [--force]
#
# 0. 동시 작업 확인 (--force로 건너뜀). 원격과 /exec 배포는 하나뿐이라 push가 통째로 덮어쓰기 때문이다
#    - 이 브랜치가 갈라진 뒤 main에 gas/ 변경이 들어왔으면 멈춘다 (그 변경을 지우게 되므로 먼저 rebase)
#    - 다른 워크트리의 gas/가 main과 다르면(다른 세션이 gas/를 고치는 중) 멈춘다
# 1. clasp push --force  로컬 gas/ → 원격 (appsscript.json이 바뀌어도 묻지 않고 덮어쓴다)
# 2. clasp redeploy <ID> 같은 배포를 새 버전으로 갱신 (주소 유지)
# 3. 배포 주소로 ?resource=<이름>을 받아 ok인지 확인 (--no-check로 건너뜀)
#
# 배포 ID는 src/server/gas.js의 API_EXEC_URL에서 읽는다 (주소를 한 곳에만 두기 위해).
# 원격 에디터에서 직접 고친 내용이 있으면 push가 덮어쓰므로 먼저 `pnpm gas:pull`로 받는다.
set -euo pipefail

cd "$(dirname "$0")/.."

CHECK_RESOURCES=(members presets exchange)
DESCRIPTION=""
CHECK=1
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --) ;; # `pnpm gas:deploy -- …`처럼 넘어온 `--`는 버린다
    --no-check) CHECK=0 ;;
    --force) FORCE=1 ;;
    *) DESCRIPTION="$arg" ;;
  esac
done

EXEC_URL=$(sed -n "s/^const API_EXEC_URL = '\(https:[^']*\/exec\)';.*/\1/p" src/server/gas.js)
DEPLOYMENT_ID=$(printf '%s' "$EXEC_URL" | sed -n 's#.*/macros/s/\([^/]*\)/exec#\1#p')
if [ -z "$DEPLOYMENT_ID" ]; then
  echo "src/server/gas.js에서 API_EXEC_URL(…/macros/s/<배포 ID>/exec)을 찾지 못했다" >&2
  exit 1
fi

if [ "$FORCE" = 0 ] && git rev-parse --verify --quiet main >/dev/null; then
  blocked=0
  if ! git diff --quiet HEAD...main -- gas/; then
    echo "✘ 이 브랜치가 갈라진 뒤 main에 gas/ 변경이 들어왔다. 올리면 그 변경이 원격에서 지워진다. 먼저 main을 rebase한다:" >&2
    git log --oneline HEAD..main -- gas/ >&2
    blocked=1
  fi
  self=$(git rev-parse --show-toplevel)
  while IFS= read -r line; do
    wt=${line#worktree }
    [ "$wt" = "$self" ] && continue
    [ -d "$wt/gas" ] || continue
    # 커밋하지 않은 변경까지 본다 (작업 폴더 ↔ main)
    if ! git -C "$wt" diff --quiet main -- gas/ 2>/dev/null; then
      echo "✘ 다른 워크트리에서 gas/를 고치는 중이다: $wt ($(git -C "$wt" branch --show-current 2>/dev/null || echo '?'))" >&2
      blocked=1
    fi
  done < <(git worktree list --porcelain | grep '^worktree ')
  if [ "$blocked" = 1 ]; then
    echo "  Apps Script 원격·배포는 하나뿐이라 동시에 올리면 서로 덮어쓴다. 한쪽이 main에 머지된 뒤 올리거나, 확인했으면 --force" >&2
    exit 1
  fi
fi

echo "▶ push"
pnpm exec clasp push --force

echo "▶ redeploy $DEPLOYMENT_ID"
if [ -n "$DESCRIPTION" ]; then
  pnpm exec clasp redeploy "$DEPLOYMENT_ID" --description "$DESCRIPTION"
else
  pnpm exec clasp redeploy "$DEPLOYMENT_ID"
fi

[ "$CHECK" = 1 ] || exit 0
status=0
for resource in "${CHECK_RESOURCES[@]}"; do
  # 서버 캐시(최대 10분)에 걸리지 않게 매개변수를 하나 더 붙인다 (매개변수가 붙은 요청은 캐시하지 않는다)
  body=$(curl -sSL --max-time 30 "$EXEC_URL?resource=$resource&nocache=$(date +%s)" || true)
  if printf '%s' "$body" | grep -q '"ok":true'; then
    count=$(printf '%s' "$body" | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const d=JSON.parse(s).data;console.log(Array.isArray(d)?`${d.length}개`:typeof d)})')
    echo "✔ $resource: $count"
  else
    echo "✘ $resource: ${body:0:300}" >&2
    status=1
  fi
done
exit $status
