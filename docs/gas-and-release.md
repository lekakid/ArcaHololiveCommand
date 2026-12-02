# Apps Script 백엔드(`gas/`) 및 배포 상세

구글 스프레드시트 연동 Apps Script 서버와 GitHub Releases 배포 절차다. 초기 `clasp` 설정과 시트 컬럼 설명은 [README.md](../README.md)를 본다.

## `gas/` 구현 및 `clasp` 규칙

- `gas/`는 Vite 빌드와 완전히 분리된다. `src/`에서 `gas/`를, `gas/`에서 `src/`를 import하지 않는다.
- `.clasp.json`은 저장소 루트에 있고 `rootDir: "gas"`를 가리키므로 `clasp` 명령은 항상 프로젝트 루트에서 실행한다. 인증 정보(`.clasprc.json`)는 사용자 홈 폴더에 둔다.
- Apps Script는 모듈 시스템이 없어 모든 `.js` 파일이 **하나의 전역 스코프**를 공유한다. `import`/`export`를 쓰지 않고 파일 간 함수·전역 변수 이름이 겹치지 않게 한다.
- 업로드 대상은 `appsscript.json`, `*.js`, `*.html`뿐이다(`pnpm gas:status`로 확인, `gas/jsconfig.json`은 에디터 타입용이라 제외).
- **원격 에디터 수정 반영**: 로컬에서 덮어쓰기 전에 반드시 `pnpm gas:pull`로 먼저 받는다.
- **비밀 값 관리**: API 인증키 등 비밀 값은 코드에 넣지 않고 Apps Script 스크립트 속성(`PropertiesService.getScriptProperties()`)에 둔다(예: `gas/exchange.js`의 `CURRENCY_API_KEY`).
- **배포 주소**: 유저스크립트는 디버그·배포 빌드 모두 버전 배포의 `/exec` 주소(`src/server/gas.js`의 `API_EXEC_URL`)만 사용한다(`/dev` 테스트 배포는 로그인 필요로 미사용).
  - 서버 코드를 수정하면 `pnpm gas:deploy`로 올린다(`push`만으로는 `/exec`에 반영되지 않음). `pnpm exec clasp deploy`는 새 배포 URL이 생기므로 쓰지 않는다.
  - `userscript.meta.js`의 `connect`에는 `script.google.com`과 `script.googleusercontent.com`을 유지한다.

## API 구조 (공용 웹 앱)

웹 앱 하나로 `resource` 쿼리 파라미터를 받아 데이터를 나눈다. 요청은 `GET <주소>?resource=<이름>`, 응답은 `{ ok: true, resource, updatedAt, data }` 또는 `{ ok: false, error }`다.

- **서버 명명 및 구조**:
  - `gas/api.js`: 진입점(`doGet`), 리소스 목록(`apiResources_()`), 서버 캐시, `onEdit`. 공용 함수는 `api` 접두어(`apiSpreadsheet_`, `apiEnsureSheet_`).
  - `gas/<리소스>.js`: 리소스별 시트 읽기(예: `gas/members.js`). 상수·함수는 리소스 이름 접두어(`MEMBERS_SHEET_NAME`, `readMemberRows_`).
  - 시트 열은 위치가 아니라 헤더 이름으로 찾는다(`MEMBERS_COLUMNS` 등).
  - `apiResources_()`는 다른 파일 함수를 참조하므로 전역 상수 대신 함수로 둔다.
- **클라이언트 호출**: 명령어에서 `GM_xmlhttpRequest`를 직접 호출하지 않고 `src/server/gas.js`를 사용한다(`apiGet(resource)` 또는 캐시 포함 `loadResource(resource, { parse, onData })`). 동시 호출은 `inflight` 맵으로 합쳐진다.
- **새 리소스 추가 순서**: `gas/<리소스>.js` 작성 → `apiResources_()` 등록(시트 사용 시 `sheets`에 시트 이름 기재해 `onEdit` 캐시 무효화 연동) → `pnpm gas:deploy` → 클라이언트에서 `loadResource('<리소스>', …)` 호출. 배포 직후 자동 검증하려면 `tools/gas-deploy.sh`의 `CHECK_RESOURCES`에도 추가한다.

## `gas:*` 명령어

| 명령 | 동작 |
| --- | --- |
| `pnpm gas:login` / `gas:clone <scriptId>` | 구글 계정 로그인 / 기존 스크립트 내려받기 (초기 1회) |
| `pnpm gas:status` | 업로드 대상 파일 목록 |
| `pnpm gas:pull` / `gas:push` | 원격 → 로컬 / 로컬 → 원격(`appsscript.json` 변경 시 `pnpm exec clasp push --force`) |
| `pnpm gas:deploy ["설명"] [--no-check] [--force]` | 동시 작업 확인(`main` 및 타 워크트리 `gas/` 비교) → `push --force` → `/exec` redeploy → 리소스 응답 확인 |
| `pnpm gas:watch` / `gas:open` / `gas:logs` | 파일 변경 시 자동 push / Apps Script 에디터 열기 / 실행 로그 확인 |

## GitHub Release 배포

- `.github/workflows/release.yml`이 `main` 푸시 때마다 `package.json` 버전을 확인해, 태그 `v<버전>` Release가 없으면 빌드 후 `HololiveCommand.user.js`·`HololiveCommand.meta.js`·`LICENSE`를 업로드한다(이미 존재하면 건너뜀).
- 사용자는 `releases/latest/download/<파일>`로 설치·자동 업데이트한다. Release를 수동으로 만들거나 지우지 않는다.
