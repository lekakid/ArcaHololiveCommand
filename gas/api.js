/**
 * 홀로라이브 커맨드 백엔드 (스프레드시트에 연결된 Apps Script) — 웹 앱 진입점과 공용 처리
 *
 * 요청: GET ?resource=<이름>[&기타 매개변수]
 * 응답: { ok: true, resource, updatedAt, data } | { ok: false, error }
 *
 * 새 리소스를 추가하는 순서:
 *   1. <리소스>.js 파일에 데이터를 읽는 함수(이름 끝에 _)를 만든다
 *   2. apiResources_()에 항목을 추가한다
 * 모든 파일이 전역 범위를 공유하므로 리소스별 상수·함수 이름에는 리소스 이름을 접두어로 붙인다.
 */

/** 서버 캐시 한 항목의 최대 크기(CacheService 제한 100KB) */
const API_CACHE_MAX_LENGTH = 100000;

/**
 * 리소스 목록. 다른 파일의 함수를 참조하므로 상수가 아니라 함수로 둔다
 * (파일이 실행되는 순서와 상관없이 요청 시점에 읽기 위해서다).
 * @returns {Record<string, { load: (params: object) => any, sheets?: string[], cacheSeconds?: number }>}
 *   load: 데이터를 돌려준다. sheets: 이 시트들을 고치면 캐시를 비운다. cacheSeconds: 서버 캐시 시간(0이면 캐시 안 함)
 */
function apiResources_() {
  return {
    members: { load: readMemberRows_, sheets: [MEMBERS_SHEET_NAME], cacheSeconds: 600 },
    presets: { load: readPresetRows_, sheets: [PRESETS_SHEET_NAME], cacheSeconds: 600 },
    // 수출입은행 API 호출 횟수는 gas/exchange.js가 직접 제한한다 (요청 매개변수·이 캐시와 상관없이)
    exchange: { load: readExchangeRates_, cacheSeconds: 600 },
  };
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  let body;
  try {
    const name = params.resource;
    const resource = apiResources_()[name];
    if (!resource) throw new Error(`알 수 없는 resource: ${name || '(없음)'}`);
    body = apiCachedJson_(name, resource, params);
  } catch (err) {
    body = JSON.stringify({ ok: false, error: String((err && err.message) || err) });
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

/** 시트를 고치면 그 시트를 쓰는 리소스의 캐시를 비워 다음 요청부터 바로 반영되게 한다 (단순 트리거). */
function onEdit(e) {
  if (!e || !e.range) return;
  const sheetName = e.range.getSheet().getName();
  const resources = apiResources_();
  const keys = Object.keys(resources).filter((name) => (resources[name].sheets || []).includes(sheetName));
  if (keys.length) CacheService.getScriptCache().removeAll(keys.map(apiCacheKey_));
}

/** 리소스 응답(JSON 문자열)을 서버 캐시에서 꺼내거나 새로 만든다. 매개변수가 붙은 요청은 캐시하지 않는다. */
function apiCachedJson_(name, resource, params) {
  const cacheable = resource.cacheSeconds > 0 && Object.keys(params).length === 1;
  const cache = CacheService.getScriptCache();
  if (cacheable) {
    const cached = cache.get(apiCacheKey_(name));
    if (cached) return cached;
  }
  const json = JSON.stringify({ ok: true, resource: name, updatedAt: Date.now(), data: resource.load(params) });
  if (cacheable && json.length < API_CACHE_MAX_LENGTH) cache.put(apiCacheKey_(name), json, resource.cacheSeconds);
  return json;
}

function apiCacheKey_(name) {
  return `api:${name}`;
}

/** 이 스크립트가 연결된 스프레드시트 */
function apiSpreadsheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('스프레드시트에 연결된 스크립트가 아니다');
  return ss;
}

/** 시트가 없으면 헤더와 함께 만든다. 리소스별 setup 함수에서 쓴다. */
function apiEnsureSheet_(name, header) {
  const ss = apiSpreadsheet_();
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}
