/**
 * 금액 문자열 읽기·원화 ↔ 엔화 계산
 * @typedef {'KRW' | 'JPY'} Currency
 */

/** 단위 문자열 → 통화 (소문자로 비교) */
const UNITS = {
  원: 'KRW',
  krw: 'KRW',
  '₩': 'KRW',
  '￦': 'KRW',
  엔: 'JPY',
  jpy: 'JPY',
  円: 'JPY',
  '¥': 'JPY',
  '￥': 'JPY',
};

const UNIT_RE = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

/** 앞뒤 단위 + 숫자(천·만·억 단위 섞기 가능) */
const AMOUNT_RE = new RegExp(`^(${UNIT_RE})?((?:\\d+(?:\\.\\d+)?[천만억]?)+)(${UNIT_RE})?$`);
const CHUNK_RE = /(\d+(?:\.\d+)?)([천만억]?)/g;
const MULTIPLIER = { '': 1, 천: 1e3, 만: 1e4, 억: 1e8 };

/**
 * `1500원`, `1,500 엔`, `¥1500`, `3만원`, `1만5천원`, `1500`(단위 없음)을 읽는다.
 * @param {string} text
 * @returns {{ value: number, currency: Currency | null } | null}
 */
export function parseAmount(text) {
  const s = text.toLowerCase().replace(/[\s,]/g, '');
  const m = s.match(AMOUNT_RE);
  if (!m || (m[1] && m[3])) return null; // 단위가 앞뒤에 다 있으면 받지 않는다
  let value = 0;
  for (const [, num, unit] of m[2].matchAll(CHUNK_RE)) value += Number(num) * MULTIPLIER[unit];
  if (!(value > 0) || !Number.isFinite(value)) return null;
  const unit = m[1] || m[3];
  return { value, currency: unit ? UNITS[unit] : null };
}

/**
 * @param {number} value
 * @param {Currency} from
 * @param {number} jpy 1엔당 원
 */
export function convert(value, from, jpy) {
  const to = from === 'KRW' ? 'JPY' : 'KRW';
  const result = from === 'KRW' ? value / jpy : value * jpy;
  return {
    fromText: format(value, from),
    toText: format(result, to),
    rateText: new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(jpy * 100),
  };
}

/** 원은 정수, 엔은 100엔 미만만 소수 한 자리까지 */
function format(value, currency) {
  const digits = currency === 'JPY' && value < 100 ? 1 : 0;
  const n = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: digits }).format(value);
  return `${n}${currency === 'KRW' ? '원' : '엔'}`;
}
