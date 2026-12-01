const REPO = 'https://github.com/lekakid/ArcaHololiveCommand';
/** 가장 최근 Release의 파일 주소 (.github/workflows/release.yml이 올린다) */
const RELEASE = `${REPO}/releases/latest/download`;

/**
 * 유저스크립트 메타데이터 (==UserScript== 머리글). vite.config.js가 vite-plugin-monkey에 넘긴다.
 * name·namespace는 홀생도우미(ArcaHoloAssistant)의 것을 그대로 써서, 설치한 홀생도우미가 이 스크립트로 업데이트되고 설정이 남게 한다.
 * @param {{ version: string, debug: boolean }} build
 */
export default function userscriptMeta({ version, debug }) {
  return {
    name: 'ArcaHoloAssistant',
    namespace: 'QoLH',
    author: 'LeKAKiD',
    license: 'MIT',
    version,
    description: `홀로라이브 커맨드: 아카라이브 홀로라이브 명령어 (아카커맨드 필요)${debug ? ' (디버그 빌드)' : ''}`,
    match: ['https://arca.live/b/*'],
    'run-at': 'document-idle',
    // Apps Script 웹 앱 (멤버 목록·환율). 응답이 googleusercontent.com으로 리디렉션된다
    // twemoji 그림 (ui/twemoji.js)
    // 멤버 프로필 사진: 유튜브·트위터
    connect: ['script.google.com', 'script.googleusercontent.com', 'cdn.jsdelivr.net', 'yt3.googleusercontent.com', 'pbs.twimg.com'],
    grant: [],
    homepageURL: REPO,
    supportURL: `${REPO}/issues`,
    // 배포 빌드만 GitHub Releases에서 업데이트한다.
    // 디버그 빌드·개발 서버로 설치한 것이 배포본으로 바뀌지 않게 넣지 않는다
    ...(debug ? {} : { updateURL: `${RELEASE}/HololiveCommand.meta.js`, downloadURL: `${RELEASE}/HololiveCommand.user.js` }),
  };
}
