import { matchAt } from './hangul.js';

/**
 * 멤버 검색 (이름·영어 이름·별명·유닛). 이모지·트위터 등 멤버를 고르는 명령어가 함께 쓴다.
 * 명령어는 자기에게 필요한 멤버만 골라(예: 이모지가 있는 멤버) buildIndex()에 넘긴다.
 */

/** 돌려줄 최대 후보 수 */
const MAX_RESULTS = 100;

/**
 * @typedef {object} IndexedKey
 * @property {string} label    화면에 보일 원래 이름
 * @property {string} text     공백을 뺀 소문자 이름
 * @property {string[]} words  낱말 목록 (낱말 첫머리 검색용)
 * @property {string} acronym  영어 두문자 (영어 이름일 때만)
 * @property {boolean} unit    유닛 키인지 (이름보다 뒤에 보이고, 표시할 때 멤버 이름을 붙인다)
 * @property {boolean} main    한국어 이름 키인지 (목록에서 이름 자리에 보이는 키)
 *
 * @typedef {object} IndexedItem
 * @property {import('./data.js').Member} item
 * @property {IndexedKey[]} keys
 *
 * @typedef {object} SearchResult
 * @property {import('./data.js').Member} item
 * @property {string} label   상태 표시줄·풍선에 보일 이름 (유닛 일치면 `멤버 · 유닛`)
 * @property {string} name    목록에 보일 멤버 이름
 * @property {string} chip    한국어 이름이 아닌 키(영어 이름·별명·유닛)로 맞았을 때 그 키. 아니면 ''
 * @property {[number, number] | null} hit  맞은 글자 범위 [시작, 길이]. 이름 일치면 name, 아니면 chip 안의 위치.
 *                                          초성 검색처럼 글자 그대로 맞지 않았으면 null
 *
 * @typedef {object} ResultGroup
 * @property {string} name   그룹 제목 (기수·유닛)
 * @property {SearchResult[]} results
 */

const normalize = (s) => s.normalize('NFC').toLowerCase();
const WORD_SPLIT = /[\s\-_.·・]+/;
const LATIN_WORD = /^[a-z0-9]+$/;

/** @param {string} label @param {{ unit?: boolean, main?: boolean }} [opts] @returns {IndexedKey | null} */
function indexKey(label, { unit = false, main = false } = {}) {
  const words = normalize(label).split(WORD_SPLIT).filter(Boolean);
  if (!words.length) return null;
  const latin = words.every((w) => LATIN_WORD.test(w));
  return {
    label,
    text: words.join(''),
    words,
    acronym: latin && words.length > 1 ? words.map((w) => w[0]).join('') : '',
    unit,
    main,
  };
}

/** @param {import('./data.js').Member[]} items @returns {IndexedItem[]} */
export function buildIndex(items) {
  return items.map((item) => ({
    item,
    keys: [
      indexKey(item.ko, { main: true }),
      ...[item.en, ...item.aliases].map((label) => indexKey(label)),
      ...(item.units || []).map((label) => indexKey(label, { unit: true })),
    ].filter(Boolean),
  }));
}

/**
 * 점수가 낮을수록 앞에 보인다. 맞지 않으면 Infinity.
 * 0 완전 일치 · 1 앞부분 일치(초성 포함) · 2 낱말 첫머리 일치 · 3 영어 두문자 · 4 중간 포함
 * 유닛 키는 같은 단계의 이름 일치보다 뒤에 오도록 0.5를 더한다.
 * @param {IndexedKey} key @param {string} q
 */
function scoreKey(key, q) {
  const s = scoreText(key, q);
  return key.unit ? s + 0.5 : s;
}

/** @param {IndexedKey} key @param {string} q */
function scoreText(key, q) {
  if (key.text === q) return 0;
  if (matchAt(key.text, q)) return 1;
  for (let i = 1; i < key.words.length; i++) if (matchAt(key.words[i], q)) return 2;
  if (key.acronym && q.length > 1 && key.acronym.startsWith(q)) return 3;
  for (let i = 1; i < key.text.length; i++) if (matchAt(key.text, q, i)) return 4;
  return Infinity;
}

/** 표시할 이름 안에서 입력과 글자 그대로 맞는 범위. 없으면 null */
function findHit(label, raw) {
  if (!raw) return null;
  const i = normalize(label).indexOf(raw);
  return i < 0 ? null : [i, raw.length];
}

/** @param {import('./data.js').Member} item */
const memberName = (item) => item.ko || item.en;

/** @param {import('./data.js').Member} item @returns {SearchResult} */
const plainResult = (item) => ({ item, label: memberName(item), name: memberName(item), chip: '', hit: null });

/**
 * @param {IndexedItem[]} index
 * @param {string} query
 * @returns {SearchResult[]}
 */
export function search(index, query) {
  const raw = normalize(query).trim();
  const q = raw.replace(/\s+/g, '');
  if (!q) return index.slice(0, MAX_RESULTS).map(({ item }) => plainResult(item));

  const scored = [];
  index.forEach(({ item, keys }, order) => {
    let best = Infinity;
    let bestKey = null;
    for (const key of keys) {
      const s = scoreKey(key, q);
      if (s < best) [best, bestKey] = [s, key];
      if (s === 0) break;
    }
    if (bestKey) scored.push({ item, key: bestKey, best, order });
  });
  scored.sort((a, b) => a.best - b.best || a.order - b.order);
  return scored.slice(0, MAX_RESULTS).map(({ item, key }) => {
    const name = memberName(item);
    if (key.main) return { item, label: name, name, chip: '', hit: findHit(name, raw) };
    return {
      item,
      label: key.unit ? `${name} · ${key.label}` : key.label,
      name,
      chip: key.label,
      hit: findHit(key.label, raw),
    };
  });
}

/**
 * 검색어가 없을 때 보일 기수·유닛 그룹.
 * 그룹 제목은 각 멤버의 첫 번째 유닛(시트 D열 맨 앞 값)들이고, 시트에 처음 나온 순서를 따른다.
 * 멤버가 이 제목 중 둘 이상에 속하면(예: 1기 + GAMERS) 그 그룹마다 모두 넣는다.
 * 유닛이 없거나 제목에 해당하는 유닛이 없는 멤버는 맨 뒤 '기타'에 넣는다.
 * @param {IndexedItem[]} index
 * @returns {ResultGroup[]}
 */
export function groupItems(index) {
  /** @type {Map<string, SearchResult[]>} */
  const groups = new Map();
  for (const { item } of index) {
    const first = (item.units || [])[0];
    if (first && !groups.has(first)) groups.set(first, []);
  }
  const rest = [];
  for (const { item } of index) {
    const mine = (item.units || []).filter((u) => groups.has(u));
    if (!mine.length) rest.push(plainResult(item));
    for (const u of new Set(mine)) groups.get(u).push(plainResult(item));
  }
  const list = [...groups].map(([name, results]) => ({ name, results }));
  if (rest.length) list.push({ name: '기타', results: rest });
  return list;
}
