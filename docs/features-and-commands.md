# 기능·명령어·프로토콜 상세 스펙

이 문서는 기능 추가, 명령어 등록, 의존 모듈(`members` 등) 및 `arca-command-client` 연동 시 참고하는 상세 규격이다. 불변 아키텍처·import 경계는 루트의 [AGENTS.md](../AGENTS.md)를 따른다.

## `src/` 세부 구성

| 경로 | 역할 |
| --- | --- |
| `src/main.js` | 진입점: `setupClientMenu`·`setupClientNotice` → `client.ready` 대기 → 현재 페이지에서 켜진 기능만 실행 → 설정 탭 등록 및 설정 변경 시 해당 기능만 재실행 |
| `src/client.js` | 아카커맨드 클라이언트(`createClient`)와 `PAGE` export |
| `src/features/index.js` | 기능 레지스트리와 JSDoc 타입 정본(`Feature`, `FeatureContext` 등) |
| `src/features/<기능-id>/` | 기능별 폴더(`index.js`, 필요 시 `style.css` 및 내부 모듈) |
| `src/platform/` | `log`·`storage`·`http`·`local-cache`·`dom`·`ime-keys`·`debug-gate` (아카커맨드 저장소에서 필요한 파일만 복사해 둔 영역) |
| `src/server/gas.js` | Apps Script 웹 앱 호출·캐시(`apiGet`, `loadResource`), 서버 주소(`API_EXEC_URL`) |
| `src/settings/store.js` | 기능별 켜기/끄기·세부 설정 값(`isFeatureEnabled`, `getFeatureOptions`, `onSettingsChange` 등). 기본값과 다른 값만 저장 |
| `src/settings/index.js` | `client.registerSettings`로 설정 탭 등록(일반 기능 → `items`, 의존 모듈 → `common`) |
| `src/ui/picker/` | 후보 피커(엔진 `command/ui/picker` 복사본. 옵션 바를 빼고 섀도 호스트·테마를 `client`로 받게 변경) |
| `src/ui/twemoji.js` | 이모지 → 인라인 SVG(엔진 `command/ui/twemoji.js` 복사본) |

### 의존 모듈 `src/features/members/` 구조

다른 기능은 반드시 `src/features/members/api.js`만 import한다.

- `index.js`: 기능 정의(`library: true`, 설정 화면 동작: 멤버 목록 새로 받기)
- `api.js`: 공개 입구
- `data.js`: 멤버 목록 불러오기(`loadMembers`·`refreshMembers`, 서버 리소스 `members`), `filterGraduated`·`INCLUDE_GRADUATED_OPTION`, `twitterUrl`·`youtubeUrl`
- `search.js`: 멤버 검색(이름·영어 이름·별명·유닛, `buildIndex`·`search`·`groupItems`)
- `hangul.js`: 초성 검색·조합 중인 마지막 글자 맞추기
- `photo.js`: 멤버 프로필 사진 받기(`loadPhoto` → 96px JPEG, 캐시는 `platform/local-cache.js`)
- `photo-glyph.js`: 프로필 사진 그리기(`photoGlyph(주소, 이모지)` → 동그란 사진 canvas)
- `candidates.js`: 멤버 검색 결과 → 명령어 후보(`memberCandidate`·`memberGroups`). 사진은 주소를 후보의 `picture`로 넣음
- `picker.js`: 멤버 피커(`createMemberPicker`: `ui/picker`에 멤버 이모지·사진 이미지를 넣음. 명령어가 아닌 화면용)
- `link-command.js`: 멤버 계정 링크 명령어(트위터·유튜브) 공통 설정(`setupMemberLinkCommand`)
- `sample.js`: 디버그 빌드에서 API 주소가 비었을 때 쓰는 예시 멤버

## 기능 스펙 및 수명 주기

각 기능의 `index.js`는 `Feature` 객체 하나를 `export default`로 내보낸다. 상세 필드 타입(`Feature`, `FeatureContext`, `Place`, `FeatureOption`, `FeatureAction`)의 정본은 [src/features/index.js](../src/features/index.js)의 JSDoc을 따른다.

- **페이지 종류**(`client.js`의 `PAGE`, 아카커맨드 `site/page.js`가 주소 형태로만 판별): `list`(글 목록), `article`(글 보기), `write`(글쓰기), `edit`(글 수정), `other`(그 밖).
- **실행 순서 및 격리**: `main.js`는 `isFeatureEnabled`가 참이고 `requires`의 기능도 모두 켜진 것만 `features` 배열 순서대로 실행하며, 한 기능에서 오류가 나도 다음 기능을 계속 실행한다.
- **의존 모듈(`library: true`)**: 여러 기능이 함께 쓰는 데이터·도구를 `api.js`로 제공한다. 스스로 켜고 끄지 않아 늘 켜진 것으로 보며(`isFeatureEnabled`가 참), 설정 화면에는 일반 기능(`items`)과 분리해 `registerSettings`의 `common` 섹션(`id`·`title`·`description`·`options`·`actions`)으로 넘겨 왼쪽 목록 맨 위 `공통 설정`에 `사용` 스위치 없이 표시한다(`settings/index.js`).
  - 섹션 `id`는 기능 `id` 그대로 쓰고, `read`·`setOption`·`reset`·`runAction`에서도 기능 `id` 자리로 주고받는다.
  - 설정 화면에는 `library`·`requires`를 넘기지 않는다. 할 일이 없으면 `run`을 두지 않는다.
  - `features/index.js` 배열에서는 쓰는 기능 뒤에 둔다(공통 설정의 섹션 순서).
- **설정 변경 반영**: 새로고침 없이 해당 기능만 다시 다룬다(다른 탭에도 반영). 끄면 `ctx.signal`만 abort하고, 켜면 `run()`을 재호출하며, 세부 설정을 바꾸면 abort 후 새 값으로 `run()`을 재호출한다.
  - 기능은 저장소를 직접 읽지 않고 `ctx.options`로만 값을 받는다. 실행 중 값 변경은 위 재실행으로 처리되므로 별도 처리가 불필요하다.
- **설정 화면 연동**: 설정 화면(아카커맨드 `command/settings/`)은 `options` 스펙만 보고 그린다. 새 종류의 입력(숫자 등)이 필요하면 아카커맨드 설정 화면을 먼저 확장하고 `settings/store.js`의 `isValid`를 맞춘다.
  - 스크립트마다 GM 저장소가 분리되어 있으므로 설정 화면은 `client.registerSettings`에 등록한 콜백으로만 값을 읽고 바꾼다. 따라서 `SettingsItem`에는 함수를 넣지 않는다(동작 버튼은 `runAction(기능 id, 동작 key)`로 호출).
  - 페이지 이름·쓸 수 있는 곳 이름은 `settings/index.js`가 문자열로 변환해 넘긴다. 다른 탭 등에서 값이 바뀌면 `registerSettings`가 돌려준 `changed()`를 호출한다.
- **`ctx.signal`(AbortSignal) 정리 규칙**:
  - `window`·`document` 등 기능 밖 요소의 리스너는 `addEventListener(type, fn, { signal })`(capture면 `{ capture: true, signal }`)로 붙인다.
  - 페이지에 추가한 DOM(피커 호스트 등), `setInterval`, `MutationObserver`는 `signal.addEventListener('abort', …, { once: true })`에서 제거·정지한다.
  - 비동기 콜백(`loadResource`의 `onData` 등)은 첫 줄을 `if (signal.aborted) return;`으로 막는다.
  - 기능이 만든 요소 내부에만 붙인 리스너는 요소와 함께 사라지므로 `signal` 생략 가능.

### 새 기능 추가 순서

1. `src/features/<기능-id>/index.js`를 만든다(필요하면 `style.css` 포함).
2. `src/features/index.js`에 import와 배열 항목을 추가한다.
3. `FEATURE.md`에 항목을 추가한다.

## 스크립트 사이 프로토콜 (`arca-command-client`)

- `arca-command-client`는 npm 패키지(`package.json`의 `dependencies`)로 받는다. `PROTOCOL` 버전(0.x 동안은 minor)이 바뀌면 아카커맨드도 같은 프로토콜 버전이어야 연동된다.
- 메시지는 `window`의 CustomEvent에 **JSON 문자열만** 싣는다. 후보·`value`·결과는 JSON 직렬화 가능한 값만 사용한다.
- 아카커맨드가 나중에 추가한 호스트 서비스는 구버전에 없을 수 있다(없는 서비스는 `call` 거절, `fire` 무시). 필요 시 `client.supports(이름)`로 먼저 확인해 분기한다.
- Tampermonkey 메뉴는 `setupClientMenu(client, { register: GM_registerMenuCommand, unregister: GM_unregisterMenuCommand, signal })`로 등록한다.
- 아카커맨드 미설치·프로토콜 버전 불일치 안내는 `setupClientNotice(client, { never, signal })`로 띄운다(`never`: 다시 보지 않기 값을 이 스크립트 GM 저장소에 보관, 설치 버튼은 기본 주소 `ARCA_COMMAND_INSTALL_URL` 사용).
- **라이브러리(`arca-command-client` 0.2.0+)**: 다른 스크립트와 기능을 주고받을 때 이벤트를 직접 쓰지 않고 아카커맨드를 경유하는 라이브러리 API를 사용한다.
  - 제공: `client.provide({ name: 'hololive-command/<서비스>', version, methods }, signal)` — 이름 앞부분은 반드시 `hololive-command`여야 하며, 받은 인자와 `this.from`은 신뢰하지 말고 검증한다.
  - 사용: `client.use(name)`. 필수 라이브러리는 `createClient`의 `info.requires`에 적는다.
  - 인자·결과는 JSON 직렬화 가능 값만 사용하며, 버전은 caret 규칙으로 매칭한다. 구버전 아카커맨드에서는 `client.supports('provide')`가 `false`다. 자세한 스펙은 `node_modules/arca-command-client`의 문서를 본다.

## 명령어 동작 방식

명령어 엔진은 아카커맨드 저장소(`ArcaCommandCore`)에 있으며, 아래 `command/`·`site/`·`host.js` 경로는 아카커맨드 저장소 기준이다.

`/`를 입력한 위치에 따라 세 가지로 동작한다.

| `/`를 친 곳 | 동작 |
| --- | --- |
| 글쓰기 본문(`.fr-element`)·댓글창(`textarea.reply-form-textarea`) | 팔레트 없이 **그 자리에서 바로** 동작 (예: `/e 키워드` → 커서 아래 후보) |
| 입력 필드가 아닌 곳(페이지 본문 등) | 화면 중앙에 **명령어 팔레트**(`command/palette/`)가 뜸 |
| 그 밖의 입력 필드(검색창·제목 등) | 아무것도 하지 않고 평소처럼 `/` 입력 |

- 바로 동작할 입력 필드 선택자는 아카커맨드의 `site/fields.js`와 `host.js`(`startCommands({ richFields, plainFields })`)에서만 관리한다.
- 입력 필드에서는 줄 처음이나 공백 뒤의 `/`, 그리고 **사용자가 직접 입력한 `/`**(`command/field/typed-slash.js`)에서만 동작한다. Esc로 닫은 `/`는 기억에서 지운다.
  - 테스트에서 명령어를 실행할 때는 반드시 `page.keyboard.type`으로 `/`를 친다(`innerHTML`·`value` 직접 대입은 동작하지 않음).
- 명령어 이름은 영문 소문자로 두고 한글 자판 상태(`yt` → `ㅛㅅ`)는 받지 않는다. 한글 이름은 지정된 명령어(`/유튜브`·`/트위터`·`/환율`·`/설정`)에만 `aliases`로 둔다.

### 명령어 등록 (`CommandDef`)

기능의 `run()`에서 `client.registerCommand(정의, signal)`로 **한 번** 등록한다. 정의 스펙은 `node_modules/arca-command-client/src/index.js`에 있다.

- 콜백(`suggest`·`enter`·`pick`·`run`·`picture`)은 기능 쪽에서 실행되고 아카커맨드가 메시지로 호출한다(`command/bridge.js`). **후보(`Candidate`)·`value`·결과는 JSON 직렬화 가능 값만** 쓴다(함수·DOM·Map 금지, `value` 참조 동일성 기대 금지). `suggest`는 Promise 반환 가능.
- **입력 필드의 키를 기능에서 직접 받지 않는다.** 키·한글 조합·직접 친 `/`·옵션 바·목록·그리드·2단계·텍스트 치환은 엔진(`command/field/index.js`)이 담당한다. 없는 동작이 필요하면 엔진 스펙을 확장한다.
- `places`: `body`(본문 등 HTML 필드), `comment`(댓글창 등 텍스트 필드), `palette`(명령어 팔레트). 기능 정의의 `places`와 일치시킨다.
- `description`(입력 필드 명령어 목록 설명), `paletteDescription`(팔레트 전용 설명), `glyph`(목록 이모지).
- `usage`: 입력 필드에서 이름을 끝까지 쳤을 때 상태 표시줄에 보일 사용법. `args`가 앞에 붙어 표시되므로(`command-line.js`의 `usageText`) `<이름>` 같은 표기를 중복해 적지 않고 그 외 안내(`Enter 그리드 피커` 등)만 적는다. 팔레트에서는 숨겨진다.
- **자동 완성**: 인자 없이 Enter로만 실행(`/d`·`/settings`)은 `noArgs: true`(이름 채우고 바로 `enter`), 인자 없이도 되는 명령어(`/e`·`/tw` 그리드, `/cc` 기준 환율)는 `optionalArgs: true`(공백 없이 이름만 채움), 그 외에는 `/<이름> `까지 채워 인자를 잇게 한다. 플래그를 채울 때도 값 받는 플래그이거나 인자가 필수인 명령어일 때만 뒤에 공백을 넣는다. 팔레트 Tab도 `suggest`·`args`가 없으면 공백을 넣지 않는다.
- `suggest({ args, flags, view })`: `view`는 `'list'`·`'grid'`·`'palette'`. 반환값은 후보 배열(`Candidate`: `label`·`detail`·`chip`·`hit`·`glyph`·`picture`·`value`·`options`), 그리드 무검색 시 그룹 `{ groups }`, 또는 힌트 `{ hint }`. 입력 필드에서는 인자를 공백 없는 토큰 하나로 치는 동안만 호출된다.
- `enter`: 입력 필드에서 인자 없이 Enter 시 동작(`'list'` | `'grid'` | 함수). 이름만 치는 동안에는 개별 목록 대신 통일된 명령어 목록이 뜬다.
- `pick(choice, ctx)` / `run({ args, flags, choice })`: 입력 필드 선택 / 팔레트 실행(팔레트 닫힌 뒤).
- `enter` 함수와 `pick` 반환값(Promise 가능): `{ write: 문자열 | { html, text } }` (`html`은 본문, `text`는 댓글창), `{ remove: true }` (본문 빈 줄이면 `<br>` 복원), `{ open: 'list' | 'grid' }`. 그사이 명령어 텍스트가 바뀌었으면 엔진이 쓰지 않는다.
- **직접 DOM 삽입**(`/d` 표 삽입 등): `enter`·`pick`이 호출된 즉시(동기로) `ctx.target()`을 호출해 위치(`field`·`node`·`start`·`end`·`intact()`·`remove()`·`caretToEnd()`)를 얻는다. 본문 삽입·실행 취소 단계 저장은 `client.insertHtml`·`client.saveUndo`를 쓴다.
- **2단계 선택(`options`)**: 후보에 `options` 배열이 있고 항목이 둘 이상이면 선택 시 목록이 그것으로 바뀌며, Esc로 1단계(목록/그리드)로 복귀한다. `pick`·`run`에는 최종 선택된 2단계 후보가 전달된다.
- `list`: `{ title, placeholder, empty, verb }` (`verb` 기본값 `'넣기'`), `list.ctrlEnter`에 설명을 적으면 Ctrl+Enter로 목록을 닫지 않고 `pick(choice, { ctrl: true })`를 호출한다(미지정 시 Ctrl+Enter가 사이트로 전달됨).
- **데이터 갱신**: 후보가 비동기 서버 데이터에 의존하면 데이터 수신 후 `registerCommand`가 반환한 `refresh()`를 호출해 열린 목록·그리드·팔레트를 갱신한다.
- **후보 이미지(`picture`)**: 후보 `picture`에 키 문자열(사진 주소 등)을 넣고 정의의 `picture(key) → Promise<Blob | null>`를 등록한다(메시지로는 base64 전송, 엔진이 캐시해 `command/ui/picture.js`로 그림). 로딩 전·실패 시 `glyph` 첫 이모지 표시.

### 플래그(옵션)와 받는 것

- `-[a-z]` 형식으로 **명령어 이름 바로 뒤에만** 온다. 묶어 쓰기(`-gs`), 값 받기(`-n 3`, 묶음에서는 마지막 글자만), `--` 뒤는 인자 처리. 파서는 `command/command-line.js` 한 곳에만 두고 기능이 직접 정규식으로 파싱하지 않는다.
- `flags: [{ key, description, value? }]`를 정의하면 팔레트·명령어 목록이 플래그 목록과 옵션 바 칩(`-g`)을 자동 생성한다.
- 옵션 안내는 상태 표시줄 대신 **옵션 바**(`command/ui/flag-line.js`)에 칩(`-g`, `-n <개수>`)으로 표시한다. 인자를 받는 명령어는 `args: { label: '검색어', type: '이름 | 기수 | 별명' }`을 적어 `검색어 [이름 | 기수 | 별명]` 형태로 표시한다(화면 문구에 '인자'라는 표현 금지, `type`은 괄호 없이 `' | '` 구분).
- 알 수 없는 옵션(`-x`)은 실행을 막지 않고 경고 칩(`unknown`)으로만 알린다. 실행 차단 오류는 중복 옵션·값 누락뿐이다.
- 이름/옵션 뒤 공백을 친 인자 입력 단계(`/tw `)에서는 목록을 유지하고 상태 표시줄에 `${args.label} 입력 · ${usage}`를 보인다. 이때 Enter도 `enter`가 처리한다.
- 플래그가 없는 명령어는 이름 뒤 텍스트 전체를 인자로 본다. 세부 설정을 일회성으로 덮어쓸 때(`-g` 등) 사용하며, 현재 설정과 같아도 오류로 보지 않는다.

### 멤버를 다루는 명령어

- 기능 정의에 `requires: ['members']`를 적고, 멤버 관련 API는 모두 `src/features/members/api.js`에서 import한다.
- `loadMembers` → 필터링 → `buildIndex` → `suggest`에서 `memberCandidate`·`memberGroups`를 반환한다(`photo` 옵션 사용 시 정의에 `picture: loadPhoto` 추가). 비명령어 UI는 `createMemberPicker`를 사용한다.
- 새 멤버 속성이 필요하면 스프레드시트 `members` 시트에 열을 추가하고 `src/features/members/data.js`의 `Member`·`sanitize`를 함께 갱신한다.
- 멤버 계정 링크 명령어(트위터·유튜브 등)는 `setupMemberLinkCommand(spec, { openTab, signal })`로 구현한다.
