# 홀로라이브 커맨드 (HololiveCommand)

아카라이브(`https://arca.live/b/*`)에서 홀로라이브 멤버 이모지·트위터·유튜브 링크·엔화 환율·대화문을 `/` 명령어로 넣는 유저스크립트다.

| 명령어 | 하는 일 |
| --- | --- |
| `/e` | 멤버 이모지 넣기 (`/e` + Enter로 그리드) |
| `/tw`·`/x`·`/트위터` | 멤버 트위터 링크 넣기·열기 |
| `/yt`·`/유튜브` | 멤버 유튜브 링크 넣기·열기 |
| `/cc`·`/환율` | 엔화 ↔ 원화 환율 |
| `/d` | 멤버 대화문 표 넣기 |

기능 목록과 자세한 동작은 [FEATURE.md](FEATURE.md)에 있다.

## 설치

명령어 엔진 **아카커맨드**가 있어야 동작한다. 유저스크립트 관리자(Tampermonkey 등)에서 아래 두 주소를 차례로 연다. 업데이트는 관리자가 알아서 받는다.

1. 아카커맨드: <https://github.com/ArcaCommand/arca-command-core/releases/latest/download/ArcaCommand.user.js>
2. 홀로라이브 커맨드: <https://github.com/lekakid/ArcaHololiveCommand/releases/latest/download/HololiveCommand.user.js>

아카커맨드가 없으면 페이지 아래에 설치 안내가 뜬다. 명령어마다 켜고 끄는 설정·세부 설정은 Tampermonkey 메뉴의 `설정`이나 `/settings`로 연다.

## 프로젝트 구성

저장소 루트가 유저스크립트 패키지 하나다. 구현 규칙은 [AGENTS.md](AGENTS.md)에 있다.

| 경로 | 역할 |
| --- | --- |
| `src/` | 유저스크립트: 진입점(`main.js`), 아카커맨드 클라이언트·설정 저장(`client.js`), 명령어(`commands/`), 공통 설정(`common/`), 서버 호출(`server/`). 헤더는 `userscript.meta.js`, 빌드 설정은 `vite.config.js` |
| `gas/` | 구글 스프레드시트에 연결된 Apps Script 백엔드 코드 (clasp로 동기화) |
| `.clasp.json` | clasp 프로젝트 설정 |
| `tools/browser/` | 실제 페이지에서 확인하는 테스트 브라우저 도구 (전용 Chrome·Firefox 프로필, puppeteer-core) |
| `tools/dev-test.mjs` | 자동화 테스트용 개발 서버(`pnpm dev:test`) 띄우기·내리기 |
| `tools/scripts.mjs` | 테스트하는 스크립트 목록 |
| `tools/gas-deploy.sh` | Apps Script 배포(`pnpm gas:deploy`) |
| `.github/workflows/release.yml` | `main`에서 버전이 올라가면 GitHub Release로 배포 |

아카커맨드와는 npm 패키지 [`arca-command-client`](https://www.npmjs.com/package/arca-command-client)의 메시지로만 이어진다. 디버그 빌드는 로드 시 콘솔에 `[HololiveCommand] <버전> 로드됨`처럼 이름과 버전을 출력한다.

## 빌드

```bash
pnpm install
pnpm dev          # 개발 서버 (3210, 디버그 빌드)
pnpm build        # 배포 빌드 → dist/HololiveCommand.user.js · HololiveCommand.meta.js
pnpm build:debug  # 디버그 빌드 → dist/HololiveCommand.debug.user.js
```

패키지 관리자는 pnpm이다(`npm install`은 쓰지 않는다).

### 개발 서버로 설치하기

개발 서버(`pnpm dev`)로 고친 코드를 바로 보려면, Tampermonkey에서 `http://localhost:3210/__vite-plugin-monkey.install.user.js`를 열어 설치한다. 이후에는 코드를 고치면 새로 고침 없이 반영된다. 아카커맨드도 개발 서버로 쓰려면 아카커맨드 저장소에서 `pnpm dev`를 띄우고 `http://localhost:3200/__vite-plugin-monkey.install.user.js`를 연다(배포본 아카커맨드를 써도 된다).

개발 서버로 설치한 것과 배포본은 헤더 이름이 같아 서로 덮어쓴다. 배포본으로 돌아가려면 설치 주소를 다시 연다.

## 배포

`package.json`의 버전을 올려 `main`에 올리면 GitHub Actions가 빌드해 Release `v<버전>`을 만든다(`HololiveCommand.user.js`·`HololiveCommand.meta.js`·`LICENSE`). 그 버전의 Release가 이미 있으면 아무것도 하지 않는다.

## 브라우저 테스트

Tampermonkey를 설치해 둔 전용 프로필의 Chrome·Firefox로 실제 아카라이브 페이지에서 확인한다. 프로필은 저장소 밖 `~/.browser-test-profiles/hololive-command/`에 있다. 테스트하는 채널은 도구가 아카라이브 메인 페이지에서 가장 처음 보이는 채널로 정한다.

이 스크립트는 아카커맨드가 있어야 하므로 아카커맨드 저장소(ArcaCommandCore)를 옆 폴더에 받아 `pnpm install`해 두고, 커밋하지 않는 `tools/siblings.local.json`에 적는다. 적은 것을 `dev:test`가 함께 띄운다.

```json
{ "arca-command": { "dir": "../ArcaCommandCore/packages/arca-command-core", "name": "아카커맨드", "log": "[ArcaCommand]" } }
```

```bash
pnpm dev:test                    # 테스트용 개발 서버 (3201부터 빈 포트, 백그라운드로 띄우고 준비되면 바로 끝난다)
pnpm browser:chrome start        # 테스트 Chrome 띄우기 (Firefox는 browser:firefox)
pnpm browser:install             # 테스트 서버의 스크립트를 Tampermonkey에 설치 (--firefox, --only=<id>)
pnpm browser:check               # 채널을 열어 스크립트 로그·오류 출력
pnpm browser:test                # 홀로라이브 커맨드의 기능을 테스트
pnpm browser:stop                # 테스트 브라우저 닫기
```

테스트 중에는 사이트에 글·댓글·추천 등을 남기는 요청이 막힌다. 테스트 규칙은 [AGENTS.md](AGENTS.md)의 "테스트 선택 기준 및 사이트 보호"와 [docs/browser-testing.md](docs/browser-testing.md)를 본다.

## Apps Script 백엔드

처음 한 번만 설정한다.

1. <https://script.google.com/home/usersettings> 에서 **Google Apps Script API**를 켠다.
2. 스프레드시트에서 **확장 프로그램 → Apps Script**로 스크립트를 만들고, 에디터의 **프로젝트 설정 → 스크립트 ID**를 복사한다.
3. 로그인하고 내려받는다.

   ```bash
   pnpm gas:login
   pnpm gas:clone <스크립트 ID>
   ```

### 웹 앱 API

모든 커맨드가 웹 앱 하나를 함께 쓴다. 요청은 `GET <주소>?resource=<이름>`이고, 응답은 `{ ok: true, resource, updatedAt, data }` 또는 `{ ok: false, error }`다.

| 위치 | 역할 |
| --- | --- |
| `gas/api.js` | 진입점(`doGet`), 리소스 목록(`apiResources_`), 서버 캐시, `onEdit` |
| `gas/<리소스>.js` | 리소스별 시트 읽기 (예: `gas/members.js`) |
| `src/server/gas.js` | 유저스크립트 쪽 호출(`apiGet`)과 캐시(`loadResource`), 서버 주소 |

1. `pnpm gas:push`로 코드를 올린다(배포 주소를 만들기 전 처음 설정이라 push만 한다).
2. 리소스별 setup 함수를 Apps Script 에디터에서 한 번 실행해 시트를 만든다. 멤버 목록(이모지·트위터·유튜브·대화문 명령어가 함께 씀)은 `setupMembersSheet`를 실행하면 헤더(한국어 이름 · 영어 이름 · 유닛 · 별명 · 이모지 · 트위터 · 유튜브 · 졸업 · 아이디 · 사진 · 리스너 · 리스너 이모지)가 있는 `members` 시트가 생긴다. 옛 `emoji` 시트가 있으면 이름을 `members`로 바꾸고, 빠진 열을 더한 뒤 열을 위 순서로 옮긴다(목록에 없는 열은 그 오른쪽에 남는다). 여러 번 실행해도 된다. 서버는 열을 헤더 이름으로 찾으므로 순서를 바꿔도 동작한다.
   - 유닛(기수·유닛·지부, 예: `3기, 홀로판타지, JP`)·별명·트위터·유튜브·리스너는 쉼표나 줄바꿈으로 여러 개 적는다.
   - 트위터는 계정 이름(`usadapekora`)을 적는다. `@usadapekora`나 `https://x.com/usadapekora`도 받는다. 맨 앞이 대표 계정이다.
   - 유튜브는 핸들(`@usadapekora`)이나 채널 ID(`UC…`)를 적는다. `https://www.youtube.com/@usadapekora`·`https://www.youtube.com/channel/UC…` 주소도 받는다. 맨 앞이 대표 채널이다.
   - 졸업은 체크박스(새로 만든 열은 체크박스)나 `O`·`Y`·`1`·`졸업` 등으로 표시한다. 졸업 멤버는 명령어의 `-g` 옵션(대화문은 피커의 학사모 버튼)을 켰을 때만 검색된다.
   - 아이디는 멤버를 가리키는 바뀌지 않는 값이다(영문 소문자·숫자·`-`, 예: `usada-pekora`). 비워 두면 서버가 영어 이름으로 만들어 적고, 그 뒤로는 고치지 않는다.
   - 리스너는 그 멤버의 팬덤 이름이다(예: `노우사기동맹`). 여러 개면 맨 앞이 대표 이름이다.
   - 리스너 이모지는 리스너를 나타낼 이모지다. 비우면 멤버 이모지를 쓴다. 리스너를 함께 쓰는 멤버(예: 후와와·모코코의 `러피언즈`)처럼 멤버 이모지와 달라야 할 때만 적는다.
3. 대화문 기타 화자 프리셋은 `emoji presets` 시트(헤더: 이름 · 이모지 · 별명)에 적는다. 시트가 없으면 처음 읽을 때(또는 `setupPresetsSheet` 실행 시) 기본 프리셋(나레이션·스태프·매니저·채팅·시청자·???)을 넣어 만든다. 이모지를 비우면 👤, 별명은 쉼표·줄바꿈으로 여러 개 적는다.
   - 사진은 프로필 사진 주소다(대화문 명령어가 씀). 비워 두면 서버가 대표 유튜브 채널(없으면 대표 트위터 계정)의 사진을 찾아 적는다. 멤버가 사진을 바꿨으면 칸을 비우거나 에디터에서 `refreshMemberPhotos`를 실행해 모두 다시 찾는다.
3. 환율 명령어(`/cc`)는 한국수출입은행 [현재환율 API](https://www.koreaexim.go.kr/ir/HPHKIR020M01?apino=2&viewtype=C) 인증키를 쓴다. Apps Script 에디터의 **프로젝트 설정 → 스크립트 속성**에 `CURRENCY_API_KEY`로 넣는다(코드·저장소에는 두지 않는다). 그다음 에디터에서 `checkExchangeRates`를 한 번 실행해 외부 요청 권한을 허용한다(허용하지 않으면 웹 앱이 `UrlFetchApp.fetch` 권한 오류를 낸다). 실행 로그에 `100엔 = …원`이 나오면 된다. 받은 환율과 마지막으로 API에 물은 시각은 스크립트 속성 `EXCHANGE_STATE`에 자동으로 저장된다(수출입은행 API의 하루 1000번 제한 때문에 서버가 이 값으로 호출 횟수를 직접 조절한다). 지우면 다음 요청 때 처음부터 다시 받는다.
4. 웹 앱 설정(실행 사용자 "나", 액세스 "모든 사용자")은 `gas/appsscript.json`의 `webapp`에 들어 있다.

주소는 빌드와 관계없이 버전 배포의 `.../exec`(`src/server/gas.js`의 `API_EXEC_URL`) 하나만 쓴다. 서버 코드를 고치면 `pnpm gas:deploy`로 올린다(push 뒤 같은 배포를 redeploy하고 응답까지 확인한다).

- 테스트 배포(`@HEAD`)의 `/dev` 주소는 쓰지 않는다(이유는 [docs/gas-and-release.md](docs/gas-and-release.md)).
- `/exec` 주소는 처음 한 번 `pnpm exec clasp deploy -d "<설명>"`로 만들고, 받은 배포 ID의 주소를 `API_EXEC_URL`에 넣는다. 이후에는 `pnpm gas:deploy`로 같은 주소를 갱신한다(`deploy`를 다시 하면 새 주소가 생긴다).

시트를 고치면 `onEdit`가 그 시트를 쓰는 리소스의 서버 캐시를 비운다. 배포 빌드의 유저스크립트는 받은 응답을 6시간 동안 저장해 둔다. 멤버 목록을 바로 확인하려면 설정 화면 `멤버 정보`의 `멤버 목록 새로 받기`를 누른다(다른 리소스는 Tampermonkey 저장소에서 `api:cache:<리소스>` 값을 지운다). 디버그 빌드는 페이지를 열 때마다 새로 받는다.

이후에는 `gas/`에서 코드를 고치고 `pnpm gas:deploy`로 올린다. 원격 에디터에서 고쳤다면 `pnpm gas:pull`로 먼저 받는다. 전체 명령과 규칙은 [docs/gas-and-release.md](docs/gas-and-release.md)를 본다.

## 라이선스

MIT
