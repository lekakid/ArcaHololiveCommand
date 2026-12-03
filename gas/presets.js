/**
 * 리소스 `presets`: 대화문 명령어(/d)에서 기타 화자로 자주 넣는 프리셋 (예: 나레이션, 스태프, 채팅).
 *
 * 시트 형식 ('emoji presets' 시트, 1행은 헤더):
 *   열은 헤더 이름으로 찾으므로 순서를 바꾸거나 열을 더해도 된다. 아래 이름의 열만 읽는다.
 *   이름 | 이모지 | 별명
 *   - 이름은 대화문에 그대로 적힐 화자 이름이다. 비어 있는 줄은 건너뛴다
 *   - 이모지는 화자 칸에 그릴 이모지다. 비우면 기본 아이콘(👤)을 쓴다(쓰는 쪽이 정한다)
 *   - 별명은 피커에서 찾을 때 쓸 다른 이름이다. 쉼표·줄바꿈으로 여러 개 적는다
 *   - 시트가 없으면 처음 읽을 때 헤더와 기본 프리셋 몇 개를 넣어 만든다
 * data: [{ name, emoji, aliases: string[] }]
 */

const PRESETS_SHEET_NAME = 'emoji presets';

/** 헤더 이름 → 응답 필드 */
const PRESETS_COLUMNS = {
  이름: 'name',
  이모지: 'emoji',
  별명: 'aliases',
};

/** 시트를 처음 만들 때 넣는 프리셋 */
const PRESETS_DEFAULT_ROWS = [
  ['나레이션', '📢', '내레이션, 해설'],
  ['스태프', '🎬', '운영'],
  ['매니저', '💼', ''],
  ['채팅', '💬', '채팅창, 댓글'],
  ['시청자', '👀', '관객'],
  ['???', '❓', '물음표, 수수께끼'],
];

/** 'emoji presets' 시트를 준비한다. 없으면 헤더와 기본 프리셋으로 만든다. 읽을 때 자동으로 부르며 에디터에서 직접 실행해도 된다 */
function setupPresetsSheet() {
  const ss = apiSpreadsheet_();
  if (ss.getSheetByName(PRESETS_SHEET_NAME)) return PRESETS_SHEET_NAME;
  const sheet = apiEnsureSheet_(PRESETS_SHEET_NAME, Object.keys(PRESETS_COLUMNS));
  sheet.getRange(2, 1, PRESETS_DEFAULT_ROWS.length, PRESETS_DEFAULT_ROWS[0].length).setValues(PRESETS_DEFAULT_ROWS);
  return PRESETS_SHEET_NAME;
}

function readPresetRows_() {
  setupPresetsSheet();
  const sheet = apiSpreadsheet_().getSheetByName(PRESETS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2 || !sheet.getLastColumn()) return [];

  // 표시값으로 읽어 이모지가 시트에 보이는 그대로 나가게 한다
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
  const header = values[0].map((h) => h.trim());
  /** 필드 → 열 번호 */
  const col = {};
  for (const name of Object.keys(PRESETS_COLUMNS)) col[PRESETS_COLUMNS[name]] = header.indexOf(name);
  const cell = (row, field) => (col[field] >= 0 ? String(row[col[field]] || '').trim() : '');

  const presets = [];
  for (const row of values.slice(1)) {
    const name = cell(row, 'name');
    if (!name) continue;
    presets.push({ name, emoji: cell(row, 'emoji'), aliases: splitMembersList_(cell(row, 'aliases')) });
  }
  return presets;
}
