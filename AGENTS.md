# AGENTS.md

이 저장소(`lekakid/ArcaHololiveCommand`)에는 아카라이브(`https://arca.live/b/*`)의 홀로라이브 명령어 유저스크립트 **홀로라이브 커맨드**와 Apps Script 백엔드(`gas/`)가 있다.
명령어 엔진 **아카커맨드**(`ArcaCommand/arca-command-core`)는 별도 저장소에 있으며, 이 스크립트와는 npm 패키지 `arca-command-client`의 메시지로만 이어진다.

## 문서 구성과 작업별 참고 문서

| 파일 | 역할 / 읽어야 할 때 |
| --- | --- |
| `AGENTS.md` | 매 작업마다 지켜야 할 불변 규칙 **원본**. 규칙 수정 시 항상 이 파일을 고친다. |
| `CLAUDE.md` | `AGENTS.md`를 가리키는 **심볼릭 링크**(`120000`). 내용을 직접 쓰지 않는다. |
| `FEATURE.md` | 구현 완료된 기능 목록·동작 요약. 기능 추가·변경·제거 시 같은 작업 안에서 갱신한다. |
| `README.md` | 프로젝트 소개·설치·시트 설정·초기 `clasp` 설정. |
| [docs/features-and-commands.md](docs/features-and-commands.md) | 명령어 추가·등록·세부 설정, 공통 설정(`members` 등), 플래그·프로토콜 구현 시 |
| [docs/ui-guidelines.md](docs/ui-guidelines.md) | 팔레트·피커·에디터·대화상자 등 화면(UI) 제작 및 수정 시 |
| [docs/browser-testing.md](docs/browser-testing.md) | 브라우저 테스트 스크립트 작성, 프로필·포트·락·`debugGate` 상세 확인 시 |
| [docs/gas-and-release.md](docs/gas-and-release.md) | `gas/` 백엔드 수정, 새 API 리소스 추가, GitHub Release 배포 확인 시 |

- `CLAUDE.md` 링크가 깨졌거나 일반 파일로 바뀌었다면 Git Bash에서 다시 만든다(`MSYS=winsymlinks:nativestrict` 필수):
  ```bash
  rm -f CLAUDE.md && MSYS=winsymlinks:nativestrict ln -s AGENTS.md CLAUDE.md
  ```
- 저장소는 `core.symlinks true`, `core.longpaths true`를 사용한다(새 clone 시 `git clone -c core.symlinks=true -c core.longpaths=true`).

## 작업 방식

- **기능 단위로 브랜치를 나눠 작업한다.** `main`에서 직접 작업하지 않고 기능 하나마다 `main`에서 새 브랜치를 만든다.
- 완료된 브랜치는 **스쿼시 머지**(`git merge --squash` / Squash and merge)로 `main`에 합치고 브랜치를 삭제한다.
- 새로운 반복 규칙은 `AGENTS.md`(또는 해당 `docs/`)에 추가하되, 규칙 변경은 기능 작업과 섞지 않고 따로 커밋한다. 규칙만으로 할 일이 분명하면 불필요한 이유 설명을 덧붙이지 않는다.
- **버전(`package.json`)**은 기능 브랜치에서 올리지 않는다(`main` 머지 후 별도 결정). 에이전트는 사용자가 먼저 말하기 전까지 버전 상향을 권하거나 묻지 않는다.
- **`git push`**는 사용자가 지시할 때만 실행한다(`main`에 올리면 바로 배포될 수 있다).
- 사용자가 띄우는 개발 서버 포트(`tools/scripts.mjs`의 `USER_PORTS`: `3200`, `3210`, `3220`, `3230`, `3231`)는 끄거나 테스트에 쓰지 않는다.

### 작업 마무리

1. 기능을 추가·변경·제거했으면 **같은 작업 안에서 `FEATURE.md`를 갱신**한다.
2. 커밋한다. **커밋 직전마다** `git branch --show-current`로 기능 브랜치 위인지 확인한다.
   - 결과가 비어 있으면(detached HEAD) 또는 `main`이면 커밋하지 않는다. 수정 사항은 `git switch -c <기능 브랜치>`로 새 브랜치에 옮긴 뒤 커밋한다.
   - 이미 detached HEAD에 커밋했다면 다른 곳으로 switch하기 전에 `git branch <기능 브랜치> HEAD`로 커밋을 브랜치에 붙잡고 사용자에게 알린다.
3. 에이전트가 띄운 테스트 서버를 `pnpm dev:test:stop`으로 내린다.
4. 사용자가 거들어야 하는 경우가 아니면 테스트 브라우저를 `pnpm browser:stop`으로 닫는다.

## 아키텍처와 import 경계

- **식별자·이름 규칙**: 표시명 `홀로라이브 커맨드`, 클라이언트 id `hololive-command`, 로그 접두어 `[HololiveCommand]`, 빌드 파일 `HololiveCommand.user.js`, 패키지명 `arca-hololive-command`, 헤더 `@name ArcaHololiveCommand`·`@namespace LeKAKiD`, localStorage 접두어 `ArcaHololiveCommand:`.
  - 설명(`package.json`의 `description`과 `userscript.meta.js`의 `@description`)은 `아카라이브 커맨드에서 홀로라이브 관련 명령어 구현 스크립트`로 동기화한다(디버그 헤더만 ` (디버그 빌드)` 추가).
- **원칙**: 명령어 하나 = `src/commands/<이름>.js` 하나(그 명령어만 쓰는 파일은 `src/commands/<이름>/`). 여러 명령어가 함께 쓰는 데이터·설정은 `src/common/<id>/`. 명령어가 아닌 기능(설정 항목)은 두지 않는다. 공용 코드는 필요할 때만 만들고 빈 파일을 미리 두지 않는다. 공용 패키지(`shared`)는 두지 않는다.
- **최상위 구성**: `src/main.js`(진입점·명령어 등록 목록), `src/client.js`(아카커맨드 클라이언트·설정 저장·공통 설정 목록), `src/commands/`(명령어), `src/common/`(공통 설정 섹션과 공용 `api.js`), `src/platform/`(브라우저 기반 유틸), `src/server/gas.js`(웹 앱 호출), `src/ui/`(공용 UI), `gas/`(Apps Script, Vite 빌드와 완전 분리), `tools/`(개발·테스트·배포 도구).

### 폴더 사이 import 방향

```
arca-command-client ← client ← ui ← common/<id> ← commands
platform·server ← (ui·common·commands)
main은 client·commands를 쓴다
예외: client는 common/<id>/index.js(공통 설정 섹션)를 가져다 createClient에 넘긴다
```

- 오른쪽은 왼쪽을 가져다 쓸 수 있고, 반대로는 쓰지 않는다. 새 파일은 가져다 쓰는 대상 중 가장 오른쪽 폴더와 같거나 더 오른쪽에 둔다.
- 쓸 수 있는 bare import는 `$`(GM API)와 `arca-command-client`뿐이다. 아카커맨드 저장소를 직접 import하지 않는다.
- 아카라이브 지식(선택자·에디터 등)은 이 저장소에 두지 않는다. 필요하면 아카커맨드 저장소(`site/`·`services`·`arca-command-client`)를 확장한 뒤 `client.supports(이름)`로 가려 쓴다.
- `common/<id>/index.js`와 그것이 가져다 쓰는 파일은 `client.js`를 import하지 않는다(순환 import).
- 명령어끼리는 import하지 않는다. 명령어는 공통 설정 폴더에서 `common/<id>/api.js`만 import한다.
- **설정**: 명령어는 `registerCommand`에 `defaultEnabled`·`options`·`actions`를 들고 등록하고, 세부 설정 값은 콜백의 `options`·`ctx.options`로 그때그때 받는다(등록할 때 붙잡아 두지 않는다). 설정 값 저장·켜기/끄기는 클라이언트와 아카커맨드가 맡으므로 이 저장소에 설정 저장·재시작 코드를 두지 않는다.
- **수명 주기 정리 불변식**: 명령어는 등록 함수가 받은 `signal`(AbortSignal)이 abort되면(HMR) 흔적 없이 정리돼야 한다. 외부 리스너는 `{ signal }`, DOM·타이머·Observer는 `abort` 리스너(`{ once: true }`), 비동기 콜백은 `if (signal.aborted) return;`으로 막는다.

## 빌드 및 코드 필수 규칙

- **패키지 관리자**: **pnpm** 전용(`npm install`·`npx` 금지, `pnpm exec` 사용). 스크립트 인자 전달 시 `--`를 붙이지 않는다.
- **메타데이터·권한**: 유저스크립트 헤더는 `userscript.meta.js`만 수정한다. `@grant`는 `autoGrant`가 채우므로 직접 나열하지 않고 `import { GM_getValue } from '$';` 형태로 가져온다. `@updateURL`·`@downloadURL`은 배포 빌드에만 넣는다.
- **저장소·로그·빌드 상수**:
  - GM 저장소 접근은 `platform/storage.js`의 `createStore('<이름>')`만 쓴다(`GM_getValue` 직접 호출 금지). 예외: `client.js`는 설정 저장용으로 `GM_getValue`·`GM_setValue`를 `createClient`의 `storage`에 넘긴다(저장 키 `<명령어 name>`·`common:<id>`와 겹치는 `createStore` 이름을 쓰지 않는다).
  - 콘솔 출력은 `platform/log.js`(`log`, `error`)만 쓴다(`console.*` 직접 호출 금지).
  - `__BUILD_VERSION__`, `__DEBUG_BUILD__` 사용 파일 상단에 `/* global ... */`를 선언하고, 디버그 전용 코드는 `if (__DEBUG_BUILD__)`로 감싼다.
- **Shadow DOM 및 UI**: 사이트 위 UI는 Shadow DOM 안에 만들고 스타일은 `?inline`으로 주입한다. 호스트에는 반드시 `stopKeyLeaks(host, onKeyDown)`(`platform/dom.js`), `THEME_CSS`, `client.isDark()`, `client.hostAttribute`를 적용한다. `stopKeyLeaks`가 window capture에서 키 이벤트를 끊으므로 Shadow DOM 내부 요소에 keydown을 붙이지 말고 `onKeyDown`에서 `e.composedPath()[0]`로 분기한다.
- **환경·언어**: 빌드 대상 `chrome117`·`firefox130`, `emptyOutDir: false` 유지. 주석과 사용자 문구는 한국어로 쓴다.

| 주요 명령 | 역할 |
| --- | --- |
| `pnpm dev` / `build` / `build:debug` | 사용자 개발 서버(3210) / 배포 빌드 / 디버그 빌드 |
| `pnpm test` / `test:watch` | 유닛 테스트(Vitest) 한 번 실행 / 감시 실행 |
| `pnpm dev:test` / `dev:test:stop` | 자동화 테스트용 개발 서버(3201+) 시작 / 종료 |
| `pnpm browser:install` / `check` / `test` / `stop` | 테스트 브라우저 설치 / 로그·오류 확인 / 기능 테스트 / 종료 |
| `pnpm gas:pull` / `gas:deploy` | Apps Script 원격 받기 / 동시 작업 확인 후 `/exec` 재배포 |

## 테스트 선택 기준 및 사이트 보호

- **검증 기준**: 명령어·설정·연결 순서를 수정했으면 `pnpm dev:test`를 띄운 뒤 `pnpm browser:test` (`basic`·`settings`·`scenarios`)를 Chrome·Firefox 두 브라우저(`--firefox`)로 돌린다. 단순 로드·오류 확인은 `pnpm browser:check`를 쓴다.
- **유닛 테스트**: `src/` 코드를 고쳤으면 `pnpm test`를 돌린다. 테스트는 대상 옆에 `<파일>.test.js`로 두고, 검색·계산·파싱처럼 브라우저 없이 확인할 수 있는 로직을 고치거나 추가하면 테스트도 함께 고친다.
  - `$`(GM API)는 `tools/test/gm-mock.js`로 바뀐다(`resetGM()`로 비우고, `setXhrHandler`로 응답을 정하고, `emitRemoteChange`로 다른 탭의 변경을 흉내 낸다). DOM이 필요하면 파일 맨 위에 `// @vitest-environment happy-dom`을 적는다.
  - `client.js`를 가져오는 파일은 `vi.mock('…/client.js')`로 막는다. happy-dom은 중첩 표의 `rows`·`cells`를 브라우저와 다르게 세므로 그런 경우는 브라우저 테스트로 확인한다.
- **테스트 작성 규약**: 브라우저 연결은 반드시 `withBrowser`를 쓰고(`connect()` 직접 호출 금지), 탭은 `openPage`·`releasePage`, 다이얼로그는 `handleDialogs`를 사용한다. 명령어 입력 테스트는 `page.keyboard.type`으로 `/`를 친다.
- **사이트 보호 불변 규칙**:
  - 아카라이브에 글·댓글·추천 등 **사이트에 남는 쓰기 동작을 절대 하지 않는다**(`withBrowser`의 `guardSiteWrites`가 비-읽기 요청 차단).
  - 글보기 테스트 시 **공지 글(`a.vrow.notice`)에 들어가지 않고** `articleLinkSelector(채널)`을 쓴다. 테스트 채널을 고정하지 않고 `findTestChannel(page)`를 쓴다.
  - 글보기에서 `page.click('body')`는 댓글창을 누를 수 있으므로 명령어 팔레트 테스트 전에는 `document.activeElement.blur()`를 호출한다.
- **설치·재설치**: 테스트에는 `tools/siblings.local.json`으로 아카커맨드 서버를 함께 띄운다. 테스트 서버 포트가 바뀌었거나 `userscript.meta.js`·`package.json` 버전이 바뀌면 반드시 `pnpm browser:install`로 재설치한다.
- **브라우저 닫기**: 테스트 스크립트는 브라우저를 닫지 않으며, 에이전트가 턴 끝에서 판단한다. 사용자가 개입해야 할 때만 열어 두고(이유 명시), 그 외에는 `pnpm browser:stop`으로 닫는다(`.claude/settings.json` Stop 훅 `turn-end.mjs`가 미종료 시 알림).

## 여러 세션이 동시에 작업할 때

- **세션마다 git 워크트리 하나·기능 브랜치 하나**를 쓴다. 메인 작업 폴더는 `main`에 두고 브랜치를 바꾸거나 같은 파일을 동시 수정하지 않는다. 새 워크트리는 `pnpm install` 후 작업한다.
- **사용자 검토용 detached HEAD**: 다른 워크트리 브랜치를 메인 폴더에서 확인할 때만 `git switch --detach <브랜치>`를 쓴다. 에이전트는 확인 요청 전 작업을 커밋하고 명령을 안내하며, detached 상태에서 수정·커밋하지 않는다.
  - 작업을 시작할 때 메인 폴더가 detached HEAD(`git branch --show-current` 결과가 빈 값)이면 사용자가 검토 중인 상태다. 그 폴더에서 수정하지 말고 새 워크트리·기능 브랜치를 만들어 작업한다(메인 폴더를 `main`으로 되돌리는 것은 사용자가 결정한다).
- **테스트 브라우저 락**: `tools/browser/lock.mjs`가 브라우저(Chrome·Firefox)별 락을 건다. 타 워크트리가 잡고 있으면 다른 브라우저(`--firefox`)를 쓰거나 대기한다(`AHA_LOCK_STEAL=1`은 종료 확인 후에만 사용).
- **Apps Script(`gas/`)**: **`gas/`는 한 번에 한 세션만 수정한다.** 변경은 하위 호환(리소스·필드 추가)으로 유지하고, `pnpm gas:deploy`의 동시 작업 체크를 우회(`--force`)하지 않는다.
- **머지 충돌 방지**: 공용 파일(`common/`, `platform/`, `client.js` 등) 변경은 먼저 작은 브랜치로 `main`에 넣고 다른 세션은 rebase한다. 스쿼시 머지 전 `main`을 rebase해 `src/main.js`·`FEATURE.md` 충돌을 해결한다.
