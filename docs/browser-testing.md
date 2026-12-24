# 브라우저 테스트 상세 가이드

실제 아카라이브 페이지에서 Tampermonkey가 설치된 전용 Chrome·Firefox 프로필을 `puppeteer-core`로 제어해 검증한다. 사이트 보호 및 기본 선택 기준은 [AGENTS.md](../AGENTS.md)를 따른다.

## 프로필 및 브라우저 연결

- 프로필 경로: 저장소 밖 `~/.browser-test-profiles/hololive-command/{chrome,firefox,downloads,locks}` (`ACC_PROFILES` 환경 변수로 변경 가능).
- 디버그 포트: `puppeteer.launch` 대신 실행 파일을 직접 띄워 연결한다(Chrome `9339`, Firefox `9340`).
- 프로필 폴더 이름과 디버그 포트는 `tools/scripts.mjs`의 `TEST_BROWSER` 한 곳에서 정한다.
- 로컬 네트워크 접근 검사 비활성화 설정은 `tools/browser/chrome.mjs`·`firefox.mjs`에 포함되어 프로필 재생성 시에도 자동 적용된다.
- **연결 규칙**: 테스트 스크립트는 반드시 `withBrowser(async (browser) => { … })`로 연결한다(`connect()` 직접 호출 금지).
  - Firefox에서 끊기지 않은 죽은 연결이 세션을 잡았으면 `pnpm browser:firefox restart`로 재시작한다.
  - `guardSiteWrites`와 브라우저 락이 `withBrowser`에서 걸린다.
- 탭과 대화상자:
  - 탭 열기/닫기는 `profiles.mjs`의 `openPage(browser)`·`releasePage(browser, page)`를 사용한다.
  - 페이지 생성 직후 `handleDialogs(page)`를 호출한다(`confirm`·`prompt`는 취소로 닫고 `[dialog:<종류>]` 출력. 확인이 필요한 테스트는 스크립트에서 별도 처리).
  - `beforeunload` 창은 `withBrowser` 연결 중 `acceptLeavePrompts`가 모든 탭에서 수락하며, Firefox는 `dom.disable_beforeunload`로 창을 띄우지 않는다.

## 테스트 서버(`dev:test`)와 스크립트 설치

- 자동화 테스트는 포트 `3201`부터 빈 포트(사용자 포트 `3200`·`3210`·`3220`·`3230`·`3231` 제외)를 골라 띄우고 포트 정보를 `node_modules/.cache/acc-dev-test.json`에 기록한다(`tools/dev-test.mjs`). `profiles.mjs`의 `devPorts`가 현재 작업 폴더의 포트 파일을 읽어 사용한다.
- `pnpm dev:test`는 서버를 백그라운드(`dev-test.mjs serve`)로 띄우고, 모든 서버가 응답하면 포트를 출력하고 바로 끝난다. 서버 출력은 `node_modules/.cache/acc-dev-test.log`에 쌓이고, 뜨지 못하면 그 끝부분을 보이며 코드 1로 끝난다. 셸을 붙잡지 않으므로 백그라운드 실행이나 `| tail` 없이 그대로 부른다.
- 다른 저장소(아카커맨드)는 여러 작업 폴더가 함께 띄우므로 vite 프로세스 락을 끄고(`--bypass-lock`) 의존성 캐시를 포트마다 나눈다(`node_modules/.vite-test-<포트>`).
- 테스트할 스크립트 목록은 `tools/scripts.mjs` 한 곳에 정의한다.
- 아카커맨드와 함께 띄우기 위해 커밋하지 않는 `tools/siblings.local.json`에 아카커맨드 경로를 적는다(저장소 루트 기준 상대 경로, 해당 저장소에 `pnpm install` 완료 필요). 자세한 예시는 [README.md](../README.md)를 본다.
- **포트 중복 실행 주의**: 테스트 프로필에 다른 저장소가 설치한 개발 스크립트가 같은 포트를 가리키고 있으면 `browser:check`에서 `로드됨` 로그가 두 번 찍힌다. 이 경우 Tampermonkey에서 중복 스크립트를 끄거나 지운다.
- `pnpm browser:install`은 테스트용 서버가 떠 있지 않으면 오류를 내고 멈춘다. 설치 후에는 HMR이 연결되어 `src/` 아래 JS·CSS 수정 시 새로고침 없이 반영된다(`main.js`가 self-accept, 글쓰기 본문 유지).
- **재설치가 필요한 경우**:
  - 테스트 서버를 다른 포트로 다시 띄웠을 때
  - `userscript.meta.js`(헤더)나 `package.json` 버전이 바뀌었을 때(안 하면 `GM_*`가 `undefined`가 됨)

## 사이트 보호·모킹·일회성 스크립트

- 글보기 테스트 시 공지 글을 피하기 위해 `profiles.mjs`의 `articleLinkSelector(채널)`(`a.vrow.notice` 제외)를 사용한다.
- 테스트 채널은 `findTestChannel(page)`로 메인 페이지 첫 번째 채널을 동적으로 찾는다.
- `withBrowser`의 `guardSiteWrites`가 `arca.live` 대상 `GET`·`HEAD`·`OPTIONS` 외 요청을 차단하고 `[blocked:<방식>] <주소>`를 출력한다.
- 글보기에서 `page.click('body')`는 가운데 댓글창을 누를 수 있으므로 명령어 팔레트 테스트 전에는 `document.activeElement.blur()`를 실행한다.
- 이 저장소가 책임지는 것만 테스트한다. 팔레트·설정 화면·켜기/끄기·안내 배너·연결 순서(지연 로드·미설치)는 아카커맨드가 자기 테스트로 보장하므로 다시 확인하지 않는다. 등록 정보(이름·title·쓸 수 있는 곳·순서)는 유닛 테스트 `src/main.test.js`로 본다.
- 일회성 확인 스크립트는 저장소가 아닌 작업용 임시 폴더에 두고, 재사용할 것만 `tools/browser/`에 추가한다.

## 브라우저 종료 및 락 (`tools/browser/lock.mjs`)

- **테스트 스크립트 안에서 브라우저를 닫지 않는다.** 종료 여부는 에이전트가 턴 끝에서 판단한다.
- `.claude/settings.json`의 Stop 훅(`tools/browser/turn-end.mjs`)이 턴 종료 시 (다른 작업 폴더가 락을 잡지 않은) 열린 테스트 브라우저를 감지해 1회 종료를 막고 알린다.
- 사용자가 개입해야 할 때(로그인·인증·화면 확인 요청 등)만 열어 두고 응답에 이유를 명시하며, 그 외에는 `pnpm browser:stop`으로 닫는다.
- **브라우저 락**: `withBrowser` 진입 시 Chrome·Firefox별로 락을 잡는다. 해당 작업 폴더의 테스트 서버가 살아 있거나 30분 내 사용 기록이 있으면 활성 락으로 보고 오류 후 중단한다(다른 브라우저를 쓰거나 종료 확인 후에만 `ACC_LOCK_STEAL=1` 사용). 락은 `pnpm dev:test:stop` 또는 `pnpm browser:stop`으로 해제된다.
- 락 획득 시 현재 서버가 띄우는 스크립트 중 다른 작업 폴더가 설치한 기록이 있으면 경고를 띄우므로 `browser:install`로 재설치한다.

## 명령어 목록

| 명령 | 동작 |
| --- | --- |
| `pnpm dev:test` / `status` / `stop` | 테스트용 개발 서버 시작(준비되면 바로 끝남)·상태·종료 (`pnpm dev:test:stop`) |
| `pnpm browser:chrome start [url...]` | 테스트 Chrome 시작 (`status`, `stop`) |
| `pnpm browser:firefox start [url...]` | 테스트 Firefox 시작 (`status`, `stop`, `restart`) |
| `pnpm browser:install [--firefox] [--only=<id>,…]` | 테스트 서버 스크립트를 Tampermonkey에 설치(아카커맨드 먼저, 다른 작업 폴더 락 시 중단) |
| `pnpm browser:check [--firefox] [url] [초]` | `[ArcaCommand]`·`[HololiveCommand]` 로그 및 오류 확인 (`--keep`, `--all-errors`) |
| `pnpm browser:test [--firefox]` | 기능 테스트(`tools/browser/command-check.mjs`, 글쓰기 화면): 팔레트 `/cc`, 본문 `/e`(목록·그리드)·`/tw`·`/cc`·`/d`(멤버 피커와 `-g`·화자 목록·기타 화자·리스너·프리셋·사진 자르기·화자 없는 줄·다시 고치기), 세부 설정이 실행 때마다 반영되는지(`/tw` 링크 주소). 끝나면 모두 기본값으로 되돌림. 공통 설정 동작 버튼은 유닛 테스트 `src/common/members/index.test.js` |
| `pnpm browser:stop [--chrome \| --firefox] [--force]` | 테스트 브라우저 종료(다른 작업 폴더 락 시 `--force` 없으면 건너뜀) |
