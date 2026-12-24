/**
 * 대화문 HTML 만들기·알아보기·읽기.
 *
 * 사이트는 글을 저장할 때 class·id·data-*를 지우므로, 대화문은 inline style만 쓴 표로 만든다.
 * 한 줄 = 표의 한 행 = [멤버 이모지 칸 | 이름 + 말풍선 칸].
 *
 * 글을 고칠 때 다시 편집할 수 있도록, 이름 뒤에 보이지 않는 글자(U+2063 INVISIBLE SEPARATOR)를 표시로 붙인다.
 * 저장 뒤에도 남는 것을 확인했다(U+200B는 지워진다). 알아볼 때는 이 표시와 표의 style을 함께 본다.
 * 표시 바로 뒤에는 멤버 아이디(members/index.js의 Member.id)를 태그 글자(U+E0000 + ASCII 코드, 보이지 않는 글자)로 붙인다.
 * 이름이 바뀌어도 다시 고칠 때 같은 멤버로 알아보기 위해서다. 멤버가 아닌 화자(기타 화자) 줄은 아이디 대신 `!` 태그 글자 하나를 붙인다. 태그 글자는 앞 글자에 붙는 글자라 표시와 한 덩어리가 되어
 * 에디터에서 커서가 한 번에 지나간다. 저장 뒤에도 남는 것을 확인했다(이미지의 alt·title 속성은 지워진다).
 * 멤버 칸에는 이모지 대신 프로필 사진(아카라이브에 올린 이미지, <img>)을 둘 수 있다. 사이트가 저장할 때 이미지의 alt를 지우므로,
 * alt가 없는 이미지를 프로필 사진으로 본다(글 보기에서 복사한 twemoji 이미지는 alt가 이모지다).
 * 이미지 주소는 경로 + 조회 키(expires·key)이고 키는 페이지를 열 때마다 서버가 새로 붙이므로, 본문에 있는 주소만 다시 쓴다(readPhotos).
 * 기타 화자의 멤버 칸에도 사용자가 고른 사진을 둘 수 있다. 다시 고칠 때는 본문에 있는 주소를 그 줄의 사진으로 읽는다.
 * 아이디 말고 내용(이름·대사)은 숨긴 데이터에 따로 담지 않고 보이는 글자에서 다시 읽는다.
 * 사용자가 에디터에서 대사를 직접 고쳐도 다시 편집할 때 어긋나지 않게 하기 위해서다.
 */

/** 대화문 표시 (보이지 않는 글자) */
export const MARK = '⁣';

/** 표의 줄 간격. 대화문인지 알아볼 때도 쓴다 */
const ROW_GAP = '6px';

// 칸의 padding은 글쓰기 에디터(Froala)의 표 칸과 같게 직접 정한다.
// 글 보기 화면은 사이트 CSS가 td에 다른 padding을 주어, 정하지 않으면 쓸 때와 모양이 달라진다
const CELL = 'border:none;padding:1px;vertical-align:top';

const STYLE = {
  table: `border-collapse:separate;border-spacing:0 ${ROW_GAP};border:none`,
  emoji: `width:48px;${CELL};text-align:center;font-size:28px;line-height:1.3`,
  emojiMany: `width:48px;${CELL};text-align:center;font-size:18px;line-height:1.3`,
  // 이모지가 2·3개면 40px 정사각형 안에 왼쪽 아래 → 오른쪽 위 대각선으로 한 줄에 하나씩 놓는다 (position 없이 줄과 정렬만 써서 저장 뒤에도 남게)
  emojiBox: 'display:block;width:40px;height:40px;margin:0 auto',
  emojiLine2: 'display:block;font-size:20px;line-height:20px;height:20px;white-space:nowrap',
  emojiLine3: 'display:block;font-size:13px;line-height:13px;height:13px;white-space:nowrap',
  photoCell: `width:48px;${CELL};text-align:center;line-height:0`,
  // 에디터(Froala)가 이미지에 붙이는 여백(class)을 inline style로 덮는다
  photo: 'width:40px;height:40px;border-radius:50%;object-fit:cover;margin:0;vertical-align:top',
  body: CELL,
  // 이름도 글자색을 정하지 않고 사이트 글자색을 옅게 보인다 (말풍선과 같은 이유)
  name: 'font-size:12px;opacity:0.6',
  // 보는 사람의 사이트 테마를 알 수 없고 저장하면 inline style만 남으므로, 배경은 반투명으로 두어 페이지 배경이 비치게 하고
  // 글자색은 정하지 않아 사이트 글자색을 따르게 한다. 밝은 테마에서는 옅은 파랑, 어두운 테마에서는 어두운 파랑으로 보인다
  bubble: 'display:inline-block;background-color:rgba(66,133,244,0.18);border-radius:12px;padding:6px 12px;line-height:1.5',
};

/**
 * 대화문 한 줄
 * @typedef {object} Line
 * @property {string} id     멤버 아이디 (모르면 '', 기타 화자는 '')
 * @property {boolean} [other] 멤버가 아닌 화자(기타 화자)인지
 * @property {string} emoji  멤버 이모지
 * @property {string} name   보일 이름
 * @property {string} text   대사 (줄바꿈은 \n)
 * @property {string} [photo] 멤버 칸에 넣을 사진 주소 (본문에 이미 올린 아카라이브 이미지). 없으면 이모지.
 *   읽은 줄에서는 기타 화자 줄에만 담는다 (멤버 사진은 readPhotos로 읽는다)
 */

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;

/** 보이는 글자 수 (ZWJ 이모지는 하나로 센다) */
export const glyphCount = (s) => (segmenter ? Array.from(segmenter.segment(s)).length : [...s].length);

/**
 * 글자에서 첫 이모지 (ZWJ·국기·키캡 이모지는 한 개로). 없으면 ''
 * @param {string} s
 */
export function firstEmoji(s) {
  const parts = segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : [...s];
  return parts.find((g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(g)) ?? '';
}

/** @param {Line[]} lines */
export function buildHtml(lines) {
  const rows = lines
    .map(
      (l) =>
        `<tr>${l.photo ? photoCell(l.photo) : emojiCell(l.emoji)}` +
        `<td style="${STYLE.body}"><span style="${STYLE.name}">${escapeHtml(l.name)}${MARK}${l.other ? OTHER_TAG : encodeId(l.id)}</span><br>` +
        `<span style="${STYLE.bubble}">${escapeHtml(l.text).replace(/\n/g, '<br>')}</span></td></tr>`,
    )
    .join('');
  return `<table style="${STYLE.table}"><tbody>${rows}</tbody></table>`;
}

/** 보이는 글자 단위로 나눈다 (ZWJ·변형 선택자 이모지는 하나로) @param {string} s */
const splitGlyphs = (s) => (segmenter ? Array.from(segmenter.segment(s), (x) => x.segment) : [...s]);

/** 줄마다 놓을 가로 정렬 (위 줄부터). 왼쪽 아래 → 오른쪽 위 대각선 */
const DIAGONAL = { 2: ['right', 'left'], 3: ['right', 'center', 'left'] };

/**
 * 이모지 멤버 칸. 이모지가 2·3개면 정사각형 안에 대각선으로 놓는다: 첫 이모지가 왼쪽 아래, 마지막이 오른쪽 위다
 * (위 줄부터 적으므로 HTML에는 거꾸로 들어간다. parseDialogue가 다시 뒤집어 읽는다). 넷 이상은 작은 글자로 한 줄에 둔다
 * @param {string} emoji
 */
function emojiCell(emoji) {
  const parts = splitGlyphs(emoji);
  const align = DIAGONAL[parts.length];
  if (!align) return `<td style="${parts.length > 1 ? STYLE.emojiMany : STYLE.emoji}">${escapeHtml(emoji)}</td>`;
  const line = parts.length === 2 ? STYLE.emojiLine2 : STYLE.emojiLine3;
  const lines = [...parts]
    .reverse()
    .map((p, i) => `<span style="${line};text-align:${align[i]}">${escapeHtml(p)}</span>`)
    .join('');
  return `<td style="${STYLE.emojiMany}"><span style="${STYLE.emojiBox}">${lines}</span></td>`;
}

/**
 * 멤버 칸의 이모지를 읽는다. 대각선으로 놓은 칸(한 줄에 하나씩 놓은 블록 span)은 위 줄부터 적혀 있으므로 뒤집어 잇는다
 * @param {HTMLTableCellElement} cell
 */
function readEmoji(cell) {
  const lines = Array.from(cell.querySelectorAll('span')).filter((s) => s.style.display === 'block' && !s.querySelector('span'));
  if (lines.length > 1) return lines.map((s) => readText(s).trim()).reverse().join('');
  return readText(cell).trim();
}

/** 프로필 사진 멤버 칸 @param {string} src 아카라이브에 올린 이미지 주소 */
export const photoCell = (src) => `<td style="${STYLE.photoCell}"><img src="${escapeHtml(src)}" style="${STYLE.photo}"></td>`;

/** 멤버 칸의 프로필 사진 이미지. 없으면 null @param {HTMLTableCellElement} cell */
const photoOfCell = (cell) =>
  /** @type {HTMLImageElement | null} */ (Array.from(cell.querySelectorAll('img')).find((img) => !img.alt) ?? null);

/** 본문에 다시 쓸 수 있는 이미지 주소인지. 에디터가 올리는 중인 이미지(blob:)나 data:는 아니다 @param {string} src */
const isImageUrl = (src) => /^(?:https?:)?\/\//.test(src);

/**
 * 본문의 대화문에 이미 올린 프로필 사진. 멤버 아이디 → 이미지 주소 (먼저 나온 것)
 * @param {Element} root 에디터 본문
 * @returns {Map<string, string>}
 */
export function readPhotos(root) {
  /** @type {Map<string, string>} */
  const photos = new Map();
  for (const table of findAllDialogues(root)) {
    for (const tr of table.rows) {
      const [cell, body] = tr.cells;
      const img = photoOfCell(cell);
      const src = img?.getAttribute('src');
      const name = body.querySelector('span');
      const id = name ? decodeId(readText(name)) : '';
      // 주소가 아닌 것은 건너뛴다. 기타 화자 줄은 아이디가 없어 여기 들어오지 않는다
      if (id && src && !photos.has(id) && isImageUrl(src)) photos.set(id, src);
    }
  }
  return photos;
}

/**
 * node가 들어 있는 대화문 표. 없으면 null
 * @param {Node | null} node
 * @param {Element} root 이 요소 밖은 보지 않는다 (에디터 본문)
 * @returns {HTMLTableElement | null}
 */
export function findDialogue(node, root) {
  const el = node && (node.nodeType === Node.ELEMENT_NODE ? /** @type {Element} */ (node) : node.parentElement);
  let table = el?.closest('table');
  while (table && root.contains(table)) {
    if (isDialogue(table)) return /** @type {HTMLTableElement} */ (table);
    table = table.parentElement?.closest('table');
  }
  return null;
}

/**
 * 본문 안의 대화문 표 (본문 순서)
 * @param {Element} root 에디터 본문
 * @returns {HTMLTableElement[]}
 */
export function findAllDialogues(root) {
  return /** @type {HTMLTableElement[]} */ (Array.from(root.querySelectorAll('table')).filter(isDialogue));
}

/** 이 스크립트가 만든 대화문 표인지 @param {Element} table */
function isDialogue(table) {
  if (!(table instanceof HTMLTableElement)) return false;
  // 에디터가 style을 `0px 6px`처럼 고쳐 적을 수 있어 글자 그대로 비교하지 않는다
  if (!table.style.borderSpacing.includes(ROW_GAP)) return false;
  if (!table.textContent.includes(MARK)) return false;
  return Array.from(table.rows).every((tr) => tr.cells.length === 2);
}

/**
 * 대화문 표를 줄 목록으로 읽는다
 * @param {HTMLTableElement} table
 * @returns {Line[]}
 */
export function parseDialogue(table) {
  return Array.from(table.rows).map((tr) => {
    const [emojiCell, body] = tr.cells;
    const spans = Array.from(body.querySelectorAll('span'));
    const name = spans[0];
    // 말풍선은 배경색이 있는 span. 없으면(에디터가 바꿨으면) 이름 뒤의 마지막 span
    const bubble = spans.find((s) => s !== name && s.style.backgroundColor) ?? spans.find((s) => s !== name && !s.contains(name));
    const rawName = name ? readText(name) : '';
    const other = isOther(rawName);
    const src = other ? (photoOfCell(emojiCell)?.getAttribute('src') ?? '') : '';
    return {
      id: other ? '' : decodeId(rawName),
      ...(other && { other: true }),
      emoji: readEmoji(emojiCell),
      name: clean(rawName),
      text: bubble ? clean(readText(bubble)) : '',
      ...(isImageUrl(src) && { photo: src }),
    };
  });
}

/**
 * 읽은 줄의 멤버를 지금 멤버 목록에 맞춘다. 아이디로 찾고, 아이디가 없는 줄(아이디를 넣기 전에 만든 대화문)은
 * 이름이 같은 멤버가 하나뿐일 때 그 멤버로 본다. 찾으면 이모지를 지금 것으로 바꾸고 아이디를 채운다. 못 찾으면 그대로 둔다.
 * 이름은 대화문에 적힌 그대로 둔다: 에디터에서 바꾼 표기 이름일 수 있기 때문이다. 기타 화자 줄은 그대로 둔다.
 * @param {Line[]} lines
 * @param {import('../../common/members/api.js').Member[]} members
 * @returns {Line[]}
 */
export function matchMembers(lines, members) {
  const nameOf = (m) => m.ko || m.en;
  return lines.map((l) => {
    if (l.other) return l; // 기타 화자는 멤버와 이름이 같아도 멤버로 보지 않는다
    let m = l.id ? members.find((x) => x.id === l.id) : undefined;
    if (!m && !l.id) {
      const same = members.filter((x) => x.id && nameOf(x) === l.name);
      if (same.length === 1) m = same[0];
    }
    if (!m) return l;
    return { ...l, id: m.id, name: l.name || nameOf(m), emoji: m.emoji || l.emoji };
  });
}

/**
 * 요소의 글자. br은 줄바꿈으로 읽는다.
 * 글 수정 화면에서는 이모지가 원문 글자로 나오지만, 글 보기에서 복사해 붙여넣은 대화문은
 * 사이트가 바꾼 twemoji 이미지(`<img alt="👯">`)일 수 있어 이미지는 alt로 읽는다
 * @param {Node} node
 */
function readText(node) {
  let out = '';
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) out += /** @type {Text} */ (child).data;
    else if (child instanceof HTMLBRElement) out += '\n';
    else if (child instanceof HTMLImageElement) out += child.alt;
    else if (child.nodeType === Node.ELEMENT_NODE) out += readText(child);
  }
  return out;
}

/** 아이디 형식 (members/index.js와 같다) */
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAG_BASE = 0xe0000;
const TAG_RE = /[\u{E0000}-\u{E007F}]/gu;

/** 아이디를 태그 글자로 바꾼다. 없거나 형식이 틀리면 '' @param {string} id */
const encodeId = (id) => (ID_RE.test(id) ? [...id].map((c) => String.fromCodePoint(TAG_BASE + c.charCodeAt(0))).join('') : '');

/** 기타 화자 표시 (태그 글자 `!`) */
const OTHER_TAG = String.fromCodePoint(TAG_BASE + 0x21);

/** 이름 칸 글자가 기타 화자 줄인지 (표시 바로 뒤 태그 글자가 `!` 하나) @param {string} s */
function isOther(s) {
  const at = s.indexOf(MARK);
  return at >= 0 && (s.slice(at + 1).match(TAG_RE) ?? []).join('') === OTHER_TAG;
}

/** 이름 칸 글자에서 표시 뒤의 태그 글자를 아이디로 읽는다. 없거나 형식이 틀리면 '' @param {string} s */
function decodeId(s) {
  const at = s.indexOf(MARK);
  if (at < 0) return '';
  const tags = s.slice(at + 1).match(TAG_RE) ?? [];
  const id = tags.map((c) => String.fromCharCode(c.codePointAt(0) - TAG_BASE)).join('');
  return ID_RE.test(id) ? id : '';
}

/** 표시·아이디 글자를 빼고, 끝의 빈 줄(에디터가 붙인 br 등)을 지운다 */
const clean = (s) => s.split(MARK).join('').replace(TAG_RE, '').replace(/ /g, ' ').replace(/\n+$/, '').trim();

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
