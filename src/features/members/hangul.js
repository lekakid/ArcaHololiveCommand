/**
 * 한글 검색 도우미: 초성 검색과 입력 중인(조합 중인) 마지막 글자 맞추기.
 */

const BASE = 0xac00;
const LAST = 0xd7a3;
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
/** 겹받침 → [남는 받침, 다음 글자로 넘어가는 초성] */
const JONG_SPLIT = {
  ㄳ: ['ㄱ', 'ㅅ'], ㄵ: ['ㄴ', 'ㅈ'], ㄶ: ['ㄴ', 'ㅎ'], ㄺ: ['ㄹ', 'ㄱ'], ㄻ: ['ㄹ', 'ㅁ'], ㄼ: ['ㄹ', 'ㅂ'],
  ㄽ: ['ㄹ', 'ㅅ'], ㄾ: ['ㄹ', 'ㅌ'], ㄿ: ['ㄹ', 'ㅍ'], ㅀ: ['ㄹ', 'ㅎ'], ㅄ: ['ㅂ', 'ㅅ'],
};

/** @returns {{ cho: number, jung: number, jong: number } | null} 완성형 음절이 아니면 null */
function decompose(ch) {
  const code = ch ? ch.charCodeAt(0) : 0;
  if (code < BASE || code > LAST) return null;
  const n = code - BASE;
  return { cho: Math.floor(n / 588), jung: Math.floor((n % 588) / 28), jong: n % 28 };
}

const compose = (cho, jung, jong) => String.fromCharCode(BASE + cho * 588 + jung * 28 + jong);

/** 글자의 초성 자모. 음절이면 초성, 초성 자모면 그대로, 그 밖은 null */
function choseongOf(ch) {
  const d = decompose(ch);
  if (d) return CHO[d.cho];
  return ch && CHO.includes(ch) ? ch : null;
}

/** 검색어 글자 q가 본문 글자 t와 맞는지 (그대로 같거나, q가 t의 초성이거나) */
function charMatches(q, t) {
  if (q === t) return true;
  return CHO.includes(q) && choseongOf(t) === q;
}

/**
 * 검색어의 마지막 글자가 아직 조합 중일 수 있다고 보고 맞춘다. 맞으면 소비한 본문 글자 수(1·2), 아니면 0.
 * 예) '페' → '펙', '달' → '닭', '펰' → '페코', '닭' → '달기'
 */
function lastCharMatches(q, text, i) {
  const t = text[i];
  if (charMatches(q, t)) return 1;
  const dq = decompose(q);
  const dt = decompose(t);
  if (!dq || !dt || dq.cho !== dt.cho || dq.jung !== dt.jung) return 0;

  // 받침을 아직 안 쳤거나, 겹받침의 앞부분까지만 쳤다
  if (dq.jong === 0) return 1;
  const tSplit = JONG_SPLIT[JONG[dt.jong]];
  if (tSplit && tSplit[0] === JONG[dq.jong]) return 1;

  // 받침이 다음 글자의 초성으로 넘어갈 자리다
  const [keep, move] = JONG_SPLIT[JONG[dq.jong]] || ['', JONG[dq.jong]];
  if (t === compose(dq.cho, dq.jung, JONG.indexOf(keep)) && choseongOf(text[i + 1]) === move) return 2;
  return 0;
}

/**
 * text의 start 위치부터 query가 맞는지 본다. 초성 검색과 조합 중인 마지막 글자를 함께 처리한다.
 * 한글이 아닌 글자는 그대로 비교하므로 영어 검색에도 쓸 수 있다.
 */
export function matchAt(text, query, start = 0) {
  let ti = start;
  for (let qi = 0; qi < query.length; qi++) {
    if (ti >= text.length) return false;
    if (qi === query.length - 1) return lastCharMatches(query[qi], text, ti) > 0;
    if (!charMatches(query[qi], text[ti])) return false;
    ti++;
  }
  return true;
}
