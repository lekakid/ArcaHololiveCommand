# 명령어·공통 설정·프로토콜 상세 스펙

이 문서는 명령어 추가·등록, 공통 설정(`members` 등) 및 `arca-command-client` 연동 시 참고하는 상세 규격이다. 불변 아키텍처·import 경계는 루트의 [AGENTS.md](../AGENTS.md)를 따른다.

## `src/` 세부 구성

| 경로 | 역할 |
| --- | --- |
| `src/main.js` | 진입점: `setupClientMenu`·`setupClientNotice` → `COMMANDS`를 차례로 등록(한 명령어의 오류가 다른 등록을 막지 않음) → `client.ready` 뒤 로드 로그 |
| `src/client.js` | 아카커맨드 클라이언트(`createClient`: `storage`·`placeLabels`·`common`)와 `PAGE` export |
| `src/commands/<이름>.js` | 명령어 하나. `export default function <이름>Command(signal)`이 `client.registerCommand`를 부른다 |
| `src/commands/<이름>/` | 그 명령어만 쓰는 내부 모듈·`style.css`·테스트 (필요할 때만) |
| `src/common/<id>/` | 공통 설정 섹션(`index.js`)과 명령어가 함께 쓰는 데이터·함수(`api.js`) |
| `src/platform/` | `log`·`storage`·`http`·`local-cache`·`dom`·`ime-keys`·`debug-gate` (아카커맨드 저장소에서 필요한 파일만 복사해 둔 영역) |
| `src/server/gas.js` | Apps Script 웹 앱 호출·캐시(`apiGet`, `loadResource`), 서버 주소(`API_EXEC_URL`) |
| `src/ui/picker/` | 후보 피커(엔진 `command/ui/picker` 복사본. 옵션 바를 빼고 섀도 호스트·테마를 `client`로 받게 변경) |
| `src/ui/twemoji.js` | 이모지 → 인라인 SVG(엔진 `command/ui/twemoji.js` 복사본) |

### 공통 설정 `src/common/members/` 구조

명령어는 반드시 `src/common/members/api.js`만 import한다.

- `index.js`: 공통 설정 섹션(`CommonSection`: 동작 버튼 `멤버 목록 새로 받기`). `client.js`가 import하므로 이 파일과 여기서 가져오는 파일(`data.js` 등)은 `client.js`를 import하지 않는다
- `api.js`: 공개 입구
- `data.js`: 멤버 목록 불러오기(`loadMembers`·`refreshMembers`, 서버 리소스 `members`), `filterGraduated`·`INCLUDE_GRADUATED_OPTION`(명령어의 `options`에 넣는 세부 설정), `twitterUrl`·`youtubeUrl`
- `search.js`: 멤버 검색(이름·영어 이름·별명·유닛, `buildIndex`·`search`·`groupItems`)
- `hangul.js`: 초성 검색·조합 중인 마지막 글자 맞추기
- `photo.js`: 멤버 프로필 사진 받기(`loadPhoto` → 96px JPEG, 캐시는 `platform/local-cache.js`)
- `photo-glyph.js`: 프로필 사진 그리기(`photoGlyph(주소, 이모지)` → 동그란 사진 canvas)
- `candidates.js`: 멤버 검색 결과 → 명령어 후보(`memberCandidate`·`memberGroups`). 사진은 주소를 후보의 `picture`로 넣음
- `picker.js`: 멤버 피커(`createMemberPicker`: `ui/picker`에 멤버 이모지·사진 이미지를 넣음. 명령어가 아닌 화면용)
- `link-command.js`: 멤버 계정 링크 명령어(트위터·유튜브)를 등록하는 함수(`setupMemberLinkCommand`)
- `sample.js`: 디버그 빌드에서 API 주소가 비었을 때 쓰는 예시 멤버

## 명령어와 설정, 수명 주기

명령어 파일은 등록 함수 하나를 `export default`로 내보낸다. 명령어 정의(`CommandDef`)·`OptionDef`·`ActionDef`·`CommonSection`의 정본은 `node_modules/arca-command-client/src/index.js`의 JSDoc이다.

```js
export default function emojiCommand(signal) {
  client.registerCommand({ name: 'e', places: ['body', 'comment'], description: '…', /* suggest·pick 등 */ defaultEnabled: true, options: [ /* … */ ] }, signal);
}
```

- **설정은 명령어가 들고 등록한다**: `defaultEnabled`(기본 true), `options`(`toggle`·`select`), `actions`(설정 화면 동작 버튼, `run`이 돌려준 글자를 안내에 보이고 던지면 실패로 보임). 값의 저장은 클라이언트가 한다(`createClient`의 `storage`, 저장 키는 `name`). 기본값과 다른 것만 저장하므로 기본값을 바꾸면 손대지 않은 값은 새 기본값을 따른다. 이름을 바꾸면 저장한 값을 잃는다.
- **세부 설정 값은 콜백이 불릴 때마다 받는다**: `suggest({ args, flags, view, options })`, `run({ args, flags, choice, options })`, `enter(ctx)`·`pick(choice, ctx)`의 `ctx.options`. 값이 바뀌어도 다시 등록하지 않으므로, 등록할 때 값을 붙잡아 두지 않는다(예: 졸업 멤버 포함 여부는 인덱스를 둘 다 만들어 두고 `suggest`에서 고른다). 에디터처럼 열려 있는 동안 값이 바뀌면 안 되는 화면은 열 때의 값을 닫을 때까지 쓴다.
- **켜기/끄기**: 꺼진 명령어도 등록한 채로 두고 아카커맨드가 목록·팔레트에서 뺀다. 명령어가 켜짐을 확인하거나 등록을 거두지 않는다.
- **설정 화면 목록**: 맨 위 `공통 설정`, 그 아래 `main.js`의 `COMMANDS` 순서. 이름은 명령어의 `title`(`arca-command-client` 0.4.1+, 40자까지)이고, 설명은 `description`이다.
  - `title`은 `기능 이름 (/<name>, /별명…)`으로 적는다(예: `트위터 링크 (/tw, /x, /트위터)`). 목록에서는 끝의 괄호를 떼어 `트위터 링크`로, 상세 화면에서는 전체와 그 옆에 `/<name>`을 보인다. 입력 필드 목록·팔레트에는 쓰이지 않는다.
  - 별명은 입력 필드 명령어 목록이 따로 보여 주므로 `description`에 적지 않는다. `description`은 입력 필드 명령어 목록에도 보이므로 짧게 쓴다(팔레트 설명 `paletteDescription`에는 별명을 적어 둔다).
- **명령어 이름은 겹치지 않는다**: 한 클라이언트가 같은 `name`을 두 번 등록하면 던진다.
- **공통 설정(`common/<id>/index.js`)**: 여러 명령어가 함께 쓰는 데이터의 설정·동작 버튼. `{ id, title, description, options, actions }`를 내보내고 `client.js`가 `createClient`의 `common`으로 넘긴다. 켜고 끄지 않는다. 값은 `client.common(id).get()`으로 읽고, 설정 화면에서 바꾸면 `client.common(id).onChange(fn, signal)`이 불린다(저장 키 `common:<id>`).
- **쓸 수 있는 곳**: 명령어는 `places`로만 보일 곳이 정해진다(페이지 종류로 등록을 막지 않는다). 본문은 글쓰기·글 수정에만, 댓글창은 글 보기에만 있다. 등록 시점에 페이지에 무언가를 만드는 명령어는 처음 쓸 때 만든다(`/d` 에디터). 페이지 종류에 따라 꼭 등록을 막아야 하면 `await client.ready` 뒤 `client.page.type`(`client.js`의 `PAGE`: `list`·`article`·`write`·`edit`·`other`)으로 정한다.
- **다른 탭**: 다른 탭에서 바꾼 설정 값은 따라가지 않는다.
- **새 종류의 입력**(숫자 등)이 필요하면 아카커맨드 설정 화면과 `arca-command-client`를 먼저 확장한다.
- **`signal`(AbortSignal) 정리 규칙**: HMR 때만 abort된다(설정을 바꿔도 abort되지 않는다).
  - `window`·`document` 등 명령어 밖 요소의 리스너는 `addEventListener(type, fn, { signal })`(capture면 `{ capture: true, signal }`)로 붙인다.
  - 페이지에 추가한 DOM(피커 호스트 등), `setInterval`, `MutationObserver`는 `signal.addEventListener('abort', …, { once: true })`에서 제거·정지한다.
  - 비동기 콜백(`loadResource`의 `onData` 등)은 첫 줄을 `if (signal.aborted) return;`으로 막는다.
  - 명령어가 만든 요소 내부에만 붙인 리스너는 요소와 함께 사라지므로 `signal` 생략 가능.

### 새 명령어 추가 순서

1. `src/commands/<이름>.js`를 만든다(함께 쓰는 파일이 있으면 `src/commands/<이름>/`).
2. `src/main.js`의 `COMMANDS`에 import와 배열 항목을 추가한다(설정 화면 목록 순서).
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
  - 라이브러리만 제공하는 것은 설정 항목 없이 `client.provide`만 한다(설정 화면의 라이브러리 보기에 보인다).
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

명령어 파일의 등록 함수에서 `client.registerCommand(정의, signal)`로 **한 번** 등록한다. 정의 스펙은 `node_modules/arca-command-client/src/index.js`에 있다.

- 콜백(`suggest`·`enter`·`pick`·`run`·`picture`·`actions[].run`)은 이 스크립트에서 실행되고 아카커맨드가 메시지로 호출한다(`command/bridge.js`). **후보(`Candidate`)·`value`·결과는 JSON 직렬화 가능 값만** 쓴다(함수·DOM·Map 금지, `value` 참조 동일성 기대 금지). `suggest`는 Promise 반환 가능.
- **입력 필드의 키를 명령어에서 직접 받지 않는다.** 키·한글 조합·직접 친 `/`·옵션 바·목록·그리드·2단계·텍스트 치환은 엔진(`command/field/index.js`)이 담당한다. 없는 동작이 필요하면 엔진 스펙을 확장한다.
- `places`: `body`(본문 등 HTML 필드), `comment`(댓글창 등 텍스트 필드), `palette`(명령어 팔레트). 설정 화면의 `쓸 수 있는 곳`도 이것으로 보인다(이름은 `client.js`의 `placeLabels`).
- `description`(입력 필드 명령어 목록 설명), `paletteDescription`(팔레트 전용 설명), `glyph`(목록 이모지).
- `usage`: 입력 필드에서 이름을 끝까지 쳤을 때 상태 표시줄에 보일 사용법. `args`가 앞에 붙어 표시되므로(`command-line.js`의 `usageText`) `<이름>` 같은 표기를 중복해 적지 않고 그 외 안내(`Enter 그리드 피커` 등)만 적는다. 팔레트에서는 숨겨진다.
- **자동 완성**: 인자 없이 Enter로만 실행(`/d`·`/settings`)은 `noArgs: true`(이름 채우고 바로 `enter`), 인자 없이도 되는 명령어(`/e`·`/tw` 그리드, `/cc` 기준 환율)는 `optionalArgs: true`(공백 없이 이름만 채움), 그 외에는 `/<이름> `까지 채워 인자를 잇게 한다. 플래그를 채울 때도 값 받는 플래그이거나 인자가 필수인 명령어일 때만 뒤에 공백을 넣는다. 팔레트 Tab도 `suggest`·`args`가 없으면 공백을 넣지 않는다.
- `suggest({ args, flags, view, options })`: `view`는 `'list'`·`'grid'`·`'palette'`. 반환값은 후보 배열(`Candidate`: `label`·`detail`·`chip`·`hit`·`glyph`·`picture`·`value`·`options`), 그리드 무검색 시 그룹 `{ groups }`, 또는 힌트 `{ hint }`. 입력 필드에서는 인자를 공백 없는 토큰 하나로 치는 동안만 호출된다.
- `enter`: 입력 필드에서 인자 없이 Enter 시 동작(`'list'` | `'grid'` | 함수). 이름만 치는 동안에는 개별 목록 대신 통일된 명령어 목록이 뜬다.
- `pick(choice, ctx)` / `run({ args, flags, choice, options })`: 입력 필드 선택 / 팔레트 실행(팔레트 닫힌 뒤).
- `enter` 함수와 `pick` 반환값(Promise 가능): `{ write: 문자열 | { html, text } }` (`html`은 본문, `text`는 댓글창), `{ remove: true }` (본문 빈 줄이면 `<br>` 복원), `{ open: 'list' | 'grid' }`. 그사이 명령어 텍스트가 바뀌었으면 엔진이 쓰지 않는다.
- **직접 DOM 삽입**(`/d` 표 삽입 등): `enter`·`pick`이 호출된 즉시(동기로) `ctx.target()`을 호출해 위치(`field`·`node`·`start`·`end`·`intact()`·`remove()`·`caretToEnd()`)를 얻는다. 본문 삽입·실행 취소 단계 저장은 `client.insertHtml`·`client.saveUndo`를 쓴다.
- **2단계 선택(`options`)**: 후보에 `options` 배열이 있고 항목이 둘 이상이면 선택 시 목록이 그것으로 바뀌며, Esc로 1단계(목록/그리드)로 복귀한다. `pick`·`run`에는 최종 선택된 2단계 후보가 전달된다.
- `list`: `{ title, placeholder, empty, verb }` (`verb` 기본값 `'넣기'`), `list.ctrlEnter`에 설명을 적으면 Ctrl+Enter로 목록을 닫지 않고 `pick(choice, { ctrl: true })`를 호출한다(미지정 시 Ctrl+Enter가 사이트로 전달됨).
- **데이터 갱신**: 후보가 비동기 서버 데이터에 의존하면 데이터 수신 후 `registerCommand`가 반환한 `refresh()`를 호출해 열린 목록·그리드·팔레트를 갱신한다.
- **명령어로 켜 두는 기능**(명령어가 끝난 뒤에도 계속 도는 켜기/끄기 상태)은 명령어를 끄면 함께 끈다. 처음 뜰 때는 반환된 핸들의 `enabled`가 `false`면 저장해 둔 기능을 되살리지 않고, `onEnabled((on) => …, signal)`로 설정 화면에서 꺼진 것을 받아 기능을 멈춘다.
- **후보 이미지(`picture`)**: 후보 `picture`에 키 문자열(사진 주소 등)을 넣고 정의의 `picture(key) → Promise<Blob | null>`를 등록한다(메시지로는 base64 전송, 엔진이 캐시해 `command/ui/picture.js`로 그림). 로딩 전·실패 시 `glyph` 첫 이모지 표시.

### 플래그(옵션)와 받는 것

- `-[a-z]` 형식으로 **명령어 이름 바로 뒤에만** 온다. 묶어 쓰기(`-gs`), 값 받기(`-n 3`, 묶음에서는 마지막 글자만), `--` 뒤는 인자 처리. 파서는 `command/command-line.js` 한 곳에만 두고 명령어가 직접 정규식으로 파싱하지 않는다.
- `flags: [{ key, description, value? }]`를 정의하면 팔레트·명령어 목록이 플래그 목록과 옵션 바 칩(`-g`)을 자동 생성한다.
- 옵션 안내는 상태 표시줄 대신 **옵션 바**(`command/ui/flag-line.js`)에 칩(`-g`, `-n <개수>`)으로 표시한다. 인자를 받는 명령어는 `args: { label: '검색어', type: '이름 | 기수 | 별명' }`을 적어 `검색어 [이름 | 기수 | 별명]` 형태로 표시한다(화면 문구에 '인자'라는 표현 금지, `type`은 괄호 없이 `' | '` 구분).
- 알 수 없는 옵션(`-x`)은 실행을 막지 않고 경고 칩(`unknown`)으로만 알린다. 실행 차단 오류는 중복 옵션·값 누락뿐이다.
- 이름/옵션 뒤 공백을 친 인자 입력 단계(`/tw `)에서는 목록을 유지하고 상태 표시줄에 `${args.label} 입력 · ${usage}`를 보인다. 이때 Enter도 `enter`가 처리한다.
- 플래그가 없는 명령어는 이름 뒤 텍스트 전체를 인자로 본다. 세부 설정을 일회성으로 덮어쓸 때(`-g` 등) 사용하며, 현재 설정과 같아도 오류로 보지 않는다.

### 멤버를 다루는 명령어

- 멤버 관련 API는 모두 `src/common/members/api.js`에서 import한다.
- `loadMembers` → 필터링 → `buildIndex` → `suggest`에서 `memberCandidate`·`memberGroups`를 반환한다(`photo` 옵션 사용 시 정의에 `picture: loadPhoto` 추가). 비명령어 UI는 `createMemberPicker`를 사용한다.
- 새 멤버 속성이 필요하면 스프레드시트 `members` 시트에 열을 추가하고 `src/common/members/data.js`의 `Member`·`sanitize`를 함께 갱신한다.
- 졸업 멤버 포함은 명령어마다 `INCLUDE_GRADUATED_OPTION`을 `options`에 넣고, 졸업 멤버를 뺀 인덱스와 넣은 인덱스를 둘 다 만들어 `flags.g || options.includeGraduated`로 고른다.
- 멤버 계정 링크 명령어(트위터·유튜브 등)는 `setupMemberLinkCommand(spec, { openTab, signal })`로 구현한다. 세부 설정은 `spec.options`로 넘기고, `spec.url(account, options)`·`openTab(url, background, options)`이 그때의 값을 받는다.
