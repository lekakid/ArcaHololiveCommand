import { GM_setClipboard } from '$';
import { client, PAGE } from '../../client.js';
import { log } from '../../platform/log.js';
import { isApiConfigured, loadResource } from '../../server/gas.js';
import { convert, parseAmount } from './convert.js';

/** 환율은 영업일에 한 번 바뀌므로 한 시간마다만 새로 받는다 */
const RATES_MAX_AGE_MS = 60 * 60 * 1000;

const EXAMPLE = '예: 1500원, 1500엔, 3만원';

/**
 * `/cc 1500원` · `/cc 1500엔` (`/환율`도 같다)
 * 원화는 엔화로, 엔화는 원화로 바꾼다. 단위 없이 숫자만 치면 두 방향을 모두 보인다.
 * 금액 없이 `/cc`만 치면 100원·100엔 기준 현재 환율을 보인다.
 * - 명령어 팔레트: 결과를 목록에 보이고, Enter로 결과를 클립보드에 복사한다
 * - 글쓰기 본문·댓글창: 치는 동안 커서 아래에 결과가 뜨고, Enter로 명령어 텍스트를 결과로 바꿔 쓴다
 * 환율은 서버 리소스 `exchange`(gas/exchange.js, 한국수출입은행 매매 기준율)에서 받는다.
 * @type {import('../index.js').Feature}
 */
export default {
  id: 'exchange-command',
  name: '엔화 환율 (/cc, /환율)',
  // 명령어 팔레트는 모든 페이지, 본문·댓글창은 그 입력 필드가 있는 페이지에서만 동작한다
  description: '/cc 금액 으로 원화와 엔화를 서로 바꾼다. 명령어 입력창에서는 결과를 복사하고, 본문·댓글창에서는 그 자리에 쓴다.',
  pages: Object.values(PAGE),
  places: ['body', 'comment', 'palette'],
  defaultEnabled: true,
  options: [
    {
      key: 'format',
      label: '결과 형식',
      description: '금액을 넣었을 때 복사하거나 글에 쓰는 글자',
      type: 'select',
      default: 'result',
      choices: [
        { value: 'result', label: '바꾼 금액만 — 159엔' },
        { value: 'paren', label: '원래 금액과 함께 — 1,500원(159엔)' },
        { value: 'arrow', label: '화살표 — 1,500원 → 159엔' },
      ],
    },
  ],
  run({ signal, options }) {
    /** @type {Rate | null} */
    let rate = null;
    const calc = (args) => calculate(args, rate, options.format);

    const command = client.registerCommand(
      {
        name: 'cc',
        aliases: ['환율'],
        places: ['body', 'comment', 'palette'],
        description: '원화 ↔ 엔화 환율 계산해 쓰기',
        paletteDescription: '원화 ↔ 엔화 환율 계산, 결과를 복사 (/환율)',
        glyph: '💱',
        usage: 'Enter 기준 환율',
        args: { label: '금액', type: '예: 1500원' },
        optionalArgs: true,
        list: { title: '환율 계산 결과', verb: '쓰기' },
        // 금액이 없으면 100원·100엔 기준 환율. 계산할 수 없으면 후보 대신 힌트를 보인다
        suggest({ args }) {
          const r = calc(args);
          if (r.hint) return { hint: `${r.hint} (${EXAMPLE})` };
          return r.results.map((x) => ({ glyph: x.glyph, label: x.label, detail: x.detail, value: x.text }));
        },
        // 금액 없이 Enter: 기준 환율 목록
        enter: 'list',
        // 본문·댓글창: 명령어 텍스트를 결과로 바꿔 쓴다
        pick(choice) {
          log(`환율 결과 입력: ${choice.label}`);
          return { write: /** @type {string} */ (choice.value) };
        },
        // 명령어 팔레트: 결과를 복사한다
        run({ choice }) {
          const text = /** @type {string | undefined} */ (choice?.value);
          if (!text) return;
          GM_setClipboard(text, 'text');
          log(`환율 결과 복사: ${choice.label}`);
          client.toast(`복사했습니다: ${text}`);
        },
      },
      signal,
    );
    signal.addEventListener('abort', () => client.removeToast(), { once: true });

    if (!isApiConfigured()) return;
    // 네트워크를 기다리지 않는다. 받는 대로 다음 계산부터 반영한다
    loadResource('exchange', {
      parse: sanitize,
      maxAge: RATES_MAX_AGE_MS,
      onData(data) {
        if (signal.aborted) return; // 받는 사이에 정리됐다 (HMR)
        rate = data;
        // 받기 전에 친 `/cc …`의 안내를 계산 결과로 바꾼다
        command.refresh();
      },
    });
  },
};

/**
 * @typedef {{ date: string, jpy: number }} Rate  jpy: 1엔당 원
 * @typedef {object} Conversion
 * @property {string} glyph   바꾼 결과의 통화 기호
 * @property {string} label   `1,500원 → 159엔`
 * @property {string} detail  환율과 기준일
 * @property {string} text    복사하거나 글에 쓸 텍스트. 결과 형식 설정에 따라 `159엔`·`1,500원(159엔)`·`1,500원 → 159엔`
 * @typedef {{ hint: string, results?: undefined } | { hint?: undefined, results: Conversion[] }} Calculation
 */

/**
 * 명령어 인자를 계산한다. 계산할 수 없으면 힌트(hint)를 돌려준다
 * @param {string} args @param {Rate | null} rate
 * @param {'result' | 'paren' | 'arrow'} format 쓰거나 복사할 텍스트의 형식 (세부 설정)
 * @returns {Calculation}
 */
export function calculate(args, rate, format) {
  if (!args) return baseRates(rate);
  const amount = parseAmount(args);
  if (!amount) return { hint: `'${args}'을(를) 금액으로 읽지 못했습니다` };
  if (!rate) return { hint: '환율을 아직 받지 못했습니다. 잠시 뒤 다시 입력하세요' };
  // 단위가 없으면 두 방향 모두, 엔화 → 원화를 먼저 보인다
  const froms = amount.currency ? [amount.currency] : /** @type {const} */ (['JPY', 'KRW']);
  return {
    results: froms.map((from) => {
      const r = convert(amount.value, from, rate.jpy);
      return {
        glyph: from === 'KRW' ? '¥' : '₩',
        label: `${r.fromText} → ${r.toText}`,
        detail: `100엔 = ${r.rateText}원 · ${rate.date} 기준`,
        text: format === 'paren' ? `${r.fromText}(${r.toText})` : format === 'arrow' ? `${r.fromText} → ${r.toText}` : r.toText,
      };
    }),
  };
}

/**
 * 금액 없이 `/cc`만 쳤을 때: 100원·100엔 기준 현재 환율. 소수 둘째 자리까지 보이고, 쓰거나 복사하는 텍스트도 `100엔 = 842.95원` 그대로다
 * @param {Rate | null} rate @returns {Calculation}
 */
export function baseRates(rate) {
  if (!rate) return { hint: '환율을 아직 받지 못했습니다. 잠시 뒤 다시 입력하세요' };
  const fmt = (n) => new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  const detail = `${rate.date} 기준 · 금액을 넣으면 계산 (예: 1500원)`;
  return {
    results: [
      // 엔화 → 원화를 먼저 보인다
      { glyph: '₩', text: `100엔 = ${fmt(100 * rate.jpy)}원` },
      { glyph: '¥', text: `100원 = ${fmt(100 / rate.jpy)}엔` },
    ].map((x) => ({ ...x, label: x.text, detail })),
  };
}

/** 서버 응답 검사 @returns {Rate} */
export function sanitize(data) {
  const jpy = Number(data?.rates?.JPY);
  if (!(jpy > 0)) throw new Error('엔화 환율이 없다');
  return { date: String(data.date ?? ''), jpy };
}
