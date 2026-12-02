/**
 * 리소스 `exchange`: 한국수출입은행 현재환율(매매 기준율). 환율 명령어(/cc)가 쓴다.
 *
 * 인증키는 코드에 두지 않고 스크립트 속성 `CURRENCY_API_KEY`에 둔다
 * (Apps Script 에디터 → 프로젝트 설정 → 스크립트 속성).
 * 처음 한 번 에디터에서 checkExchangeRates()를 실행해 외부 요청 권한을 허용한다.
 *
 * 수출입은행 API는 하루 1000번 제한이 있다. 웹 앱은 누구나 호출할 수 있으므로, API를 호출할지는
 * 요청 형태(매개변수·서버 캐시)와 상관없이 여기서 정한다. 받은 환율과 마지막으로 물은 시각은
 * 스크립트 속성 `EXCHANGE_STATE`에 두고, 아래 경우에만 API를 호출한다.
 *   - 저장한 환율이 없을 때: 오늘부터 하루씩 거슬러 올라가며 환율이 있는 날을 찾는다 (처음 한 번)
 *   - 저장한 환율이 오늘 것이 아니고, 평일 11시(KST) 이후이고, 마지막으로 물은 지 30분이 지났을 때: 오늘 날짜만 묻는다
 *     (API는 영업일 11시쯤 그날 환율을 올리고, 주말·공휴일·11시 전에는 빈 배열을 돌려준다)
 * 그 밖에는 저장한 환율(가장 가까운 이전 영업일)을 돌려준다. API가 실패해도 마찬가지다.
 * 동시에 들어온 요청이 함께 API를 호출하지 않게 LockService로 막는다.
 * 그래서 평일 1~2번, 주말 0번, 공휴일 최대 26번(11시~24시 30분마다)만 호출한다.
 *
 * data: { date: 'YYYY-MM-DD', rates: { JPY: 9.4512, USD: 1393.5, … } }  — 1단위당 원
 */

const EXCHANGE_API_URL = 'https://oapi.koreaexim.go.kr/site/program/financial/exchangeJSON';
const EXCHANGE_KEY_PROPERTY = 'CURRENCY_API_KEY';
/** { result: { date, rates } | null, checkedAt: number } */
const EXCHANGE_STATE_PROPERTY = 'EXCHANGE_STATE';
/** 이전 형식(받은 환율만). 있으면 EXCHANGE_STATE로 옮긴다 */
const EXCHANGE_LEGACY_PROPERTY = 'EXCHANGE_LAST';
/** 오늘 환율을 다시 묻기까지의 간격 */
const EXCHANGE_RETRY_MS = 30 * 60 * 1000;
/** 그날 환율이 올라오는 시각(KST, 시) */
const EXCHANGE_PUBLISH_HOUR = 11;
/** 환율이 있는 날을 찾아 거슬러 올라갈 최대 일수 (설·추석 연휴 + 주말) */
const EXCHANGE_LOOKBACK_DAYS = 10;
const EXCHANGE_LOCK_WAIT_MS = 10000;

/** API 오류 코드 (result) */
const EXCHANGE_RESULT_ERRORS = {
  2: 'DATA 코드 오류',
  3: '인증코드 오류',
  4: '일일 제한 횟수 마감',
};

/**
 * 환율을 받아 로그로 보인다. 에디터에서 직접 실행한다.
 * 처음 실행하면 외부 요청(UrlFetchApp) 권한을 묻는다. 이 권한을 한 번 허용해야 웹 앱에서도 환율을 받을 수 있다.
 */
function checkExchangeRates() {
  const result = readExchangeRates_();
  const state = loadExchangeState_();
  Logger.log(`${result.date} 100엔 = ${(result.rates.JPY * 100).toFixed(2)}원 (통화 ${Object.keys(result.rates).length}개)`);
  Logger.log(`마지막으로 API에 물은 시각: ${state.checkedAt ? new Date(state.checkedAt) : '없음'}`);
}

function readExchangeRates_() {
  const now = new Date();
  let state = loadExchangeState_();
  if (!shouldFetchExchange_(state, now)) return state.result;

  // 동시에 들어온 요청은 한 곳만 API를 호출한다. 기다리다 못 받으면 저장한 환율을 준다
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(EXCHANGE_LOCK_WAIT_MS)) {
    if (state.result) return state.result;
    throw new Error('환율을 받는 중이다. 잠시 뒤 다시 요청한다');
  }
  try {
    state = loadExchangeState_(); // 기다리는 사이 다른 요청이 받았을 수 있다
    if (!shouldFetchExchange_(state, now)) return state.result;

    const key = PropertiesService.getScriptProperties().getProperty(EXCHANGE_KEY_PROPERTY);
    if (!key) {
      if (state.result) return state.result;
      throw new Error(`스크립트 속성 ${EXCHANGE_KEY_PROPERTY}가 없다`);
    }
    // 실패해도 간격을 지키도록 묻기 전에 시각부터 저장한다
    state.checkedAt = now.getTime();
    saveExchangeState_(state);
    try {
      const result = state.result ? fetchExchangeDate_(key, now) : fetchExchangeLatest_(key, now);
      if (result) {
        state.result = result;
        saveExchangeState_(state);
      }
    } catch (err) {
      if (!state.result) throw err;
      console.warn(`환율을 받지 못해 저장한 환율(${state.result.date})을 준다: ${err && err.message}`);
    }
    return state.result;
  } finally {
    lock.releaseLock();
  }
}

/** API를 불러야 하는지 */
function shouldFetchExchange_(state, now) {
  // 받은 적이 없으면 시각만 지킨다 (인증키 오류 등으로 계속 실패할 때 API를 몰아서 호출하지 않게)
  if (!state.result) return now.getTime() - state.checkedAt >= EXCHANGE_RETRY_MS;
  if (state.result.date === exchangeDateText_(now)) return false; // 오늘 환율을 이미 받았다
  const day = Number(Utilities.formatDate(now, 'Asia/Seoul', 'u')); // 1=월 … 7=일
  const hour = Number(Utilities.formatDate(now, 'Asia/Seoul', 'H'));
  if (day >= 6 || hour < EXCHANGE_PUBLISH_HOUR) return false; // 아직 오늘 환율이 없다
  return now.getTime() - state.checkedAt >= EXCHANGE_RETRY_MS;
}

/** @returns {{ result: { date: string, rates: Record<string, number> } | null, checkedAt: number }} */
function loadExchangeState_() {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(EXCHANGE_STATE_PROPERTY);
  if (raw) return JSON.parse(raw);
  const legacy = props.getProperty(EXCHANGE_LEGACY_PROPERTY);
  return { result: legacy ? JSON.parse(legacy) : null, checkedAt: 0 };
}

function saveExchangeState_(state) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty(EXCHANGE_STATE_PROPERTY, JSON.stringify(state));
  props.deleteProperty(EXCHANGE_LEGACY_PROPERTY);
}

/** 그날 환율. 아직 없으면 null */
function fetchExchangeDate_(key, day) {
  const rows = fetchExchangeDay_(key, Utilities.formatDate(day, 'Asia/Seoul', 'yyyyMMdd'));
  return rows.length ? { date: exchangeDateText_(day), rates: parseExchangeRows_(rows) } : null;
}

/** 그날부터 거슬러 올라가며 환율이 있는 첫날의 환율 */
function fetchExchangeLatest_(key, from) {
  const day = new Date(from.getTime());
  for (let i = 0; i < EXCHANGE_LOOKBACK_DAYS; i++) {
    const result = fetchExchangeDate_(key, day);
    if (result) return result;
    day.setDate(day.getDate() - 1);
  }
  throw new Error(`최근 ${EXCHANGE_LOOKBACK_DAYS}일 동안 환율이 없다`);
}

/** KST 날짜 'YYYY-MM-DD' */
function exchangeDateText_(day) {
  return Utilities.formatDate(day, 'Asia/Seoul', 'yyyy-MM-dd');
}

/** 하루치 응답. 그날 환율이 없으면 빈 배열 */
function fetchExchangeDay_(key, searchdate) {
  const url = `${EXCHANGE_API_URL}?authkey=${encodeURIComponent(key)}&searchdate=${searchdate}&data=AP01`;
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const code = res.getResponseCode();
  if (code !== 200) throw new Error(`수출입은행 API HTTP ${code}`);
  const rows = JSON.parse(res.getContentText() || '[]');
  if (!Array.isArray(rows)) throw new Error('수출입은행 API: 알 수 없는 응답');
  const failed = rows.find((r) => r && r.result !== 1);
  if (failed) {
    throw new Error(`수출입은행 API: ${EXCHANGE_RESULT_ERRORS[failed.result] || `오류 ${failed.result}`}`);
  }
  return rows;
}

/**
 * 통화별 1단위당 원. `JPY(100)`처럼 100단위로 오는 통화는 100으로 나눈다.
 * @returns {Record<string, number>}
 */
function parseExchangeRows_(rows) {
  const rates = {};
  for (const r of rows) {
    const m = String(r.cur_unit || '').match(/^([A-Z]{3})(?:\((\d+)\))?$/);
    const rate = Number(String(r.deal_bas_r || '').replace(/,/g, ''));
    if (!m || !(rate > 0)) continue;
    rates[m[1]] = rate / Number(m[2] || 1);
  }
  return rates;
}
