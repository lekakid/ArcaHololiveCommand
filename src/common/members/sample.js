/**
 * 디버그 빌드 전용 예시 데이터. server/gas.js의 API 주소가 비어 있을 때만 쓴다.
 * 실제 데이터는 스프레드시트의 'members' 시트에서 관리한다.
 * @type {import('./data.js').Member[]}
 */
export const SAMPLE_MEMBERS = [
  ['👯‍♀️', '우사다 페코라', 'Usada Pekora', ['3기', '홀로판타지', 'JP'], ['페코', '페코짱'], 'usadapekora'],
  ['🏴‍☠️', '호쇼 마린', 'Houshou Marine', ['3기', '홀로판타지', 'JP'], ['선장', '마린선장'], 'houshoumarine'],
  ['☄️', '호시마치 스이세이', 'Hoshimachi Suisei', ['0기', 'JP'], ['스이짱'], 'suisei_hosimati'],
  ['🌸', '사쿠라 미코', 'Sakura Miko', ['0기', 'JP'], ['미코치'], 'sakuramiko35'],
  ['🌽', '시라카미 후부키', 'Shirakami Fubuki', ['1기', 'GAMERS', 'JP'], ['후부키', '여우'], 'shirakamifubuki'],
  ['🥐', '이누가미 코로네', 'Inugami Korone', ['GAMERS', 'JP'], ['코로네', '멍멍이'], 'inugamikorone'],
  ['🍙', '네코마타 오카유', 'Nekomata Okayu', ['GAMERS', 'JP'], ['오카유'], 'nekomataokayu'],
  ['🚑', '오오조라 스바루', 'Oozora Subaru', ['2기', 'JP'], ['스바루'], 'oozorasubaru'],
  ['🔥', '시라누이 후레아', 'Shiranui Flare', ['3기', '홀로판타지', 'JP'], ['후레아'], 'shiranuiflare'],
  ['⚔️', '시로가네 노엘', 'Shirogane Noel', ['3기', '홀로판타지', 'JP'], ['단장'], 'shiroganenoel'],
  ['💫', '아마네 카나타', 'Amane Kanata', ['4기', '홀로포스', 'JP'], ['카나타'], 'amanekanatach'],
  ['👾', '토코야미 토와', 'Tokoyami Towa', ['4기', '홀로포스', 'JP'], ['토와'], 'tokoyamitowa'],
  ['🐏', '츠노마키 와타메', 'Tsunomaki Watame', ['4기', '홀로포스', 'JP'], ['와타메'], 'tsunomakiwatame'],
  ['', '친구A', '', ['스태프'], [], ''],
  ['🐉', '키류 코코', 'Kiryu Coco', ['4기', '홀로포스', 'JP'], ['코코', '회장'], 'kiryucoco'],
  ['🔱', '가우르 구라', 'Gawr Gura', ['Myth', 'EN'], ['구라', '상어'], 'gawrgura'],
  ['💀', '모리 칼리오페', 'Mori Calliope', ['Myth', 'EN'], ['칼리'], 'moricalliope'],
].map(([emoji, ko, en, units, aliases, twitter], i) => ({
  id: en ? en.toLowerCase().replace(/[^a-z0-9]+/g, '-') : `member-${i + 1}`,
  emoji,
  photo: '',
  ko,
  en,
  units,
  aliases,
  twitter: twitter ? [twitter] : [],
  // 예시 데이터는 트위터 계정 이름을 유튜브 핸들로도 쓴다
  youtube: twitter ? [`@${twitter}`] : [],
  // 졸업 설정 테스트용
  graduated: ko === '키류 코코',
}));
