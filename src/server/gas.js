/* global __DEBUG_BUILD__ */
import { httpGet } from '../platform/http.js';
import { createStore } from '../platform/storage.js';
import { log, error } from '../platform/log.js';

/**
 * Apps Script 웹 앱(gas/) 호출. 모든 기능·커맨드가 이 파일로만 서버를 호출한다.
 * 요청: GET <주소>?resource=<이름>  응답: { ok: true, data } | { ok: false, error }
 */

/**
 * 버전 배포 주소 (`.../macros/s/<배포 ID>/exec`, 액세스: 모든 사용자). 디버그·배포 빌드 모두 이 주소를 쓴다.
 * 테스트 배포(`/dev`)는 스크립트 편집 권한이 있는 구글 계정 로그인이 필요해 자동화 테스트 브라우저에서 열 수 없기 때문이다.
 * 갱신은 `pnpm exec clasp redeploy <배포 ID>`로 같은 주소를 유지한다.
 */
const API_EXEC_URL = 'https://script.google.com/macros/s/AKfycbxg8zFYQeu53_vA3NLw1vjS61IUgwnsCRxp15w2UUdJull0MTYPx5r24gqaafK6Qs4/exec';

/** 실제로 호출할 주소. 비어 있으면 서버를 호출하지 않는다. */
const API_URL = API_EXEC_URL;

/**
 * 저장해 둔 응답을 새로 받기까지의 기본 시간.
 * 디버그 빌드는 redeploy·시트 수정이 바로 보이도록 페이지를 열 때마다 새로 받는다.
 */
const DEFAULT_MAX_AGE_MS = __DEBUG_BUILD__ ? 0 : 6 * 60 * 60 * 1000;

const REQUEST_TIMEOUT_MS = 15000;

const store = createStore('api');

/** 진행 중인 loadResource 요청. 같은 리소스를 여러 기능이 호출해도 서버에는 한 번만 묻는다 @type {Map<string, Promise<any>>} */
const inflight = new Map();

/** 서버를 호출할 수 있는지 (주소가 설정됐는지) */
export const isApiConfigured = () => Boolean(API_URL);

/**
 * 리소스를 한 번 받는다.
 * @param {string} resource gas/api.js의 apiResources_()에 등록한 이름
 * @param {Record<string, string>} [params] 추가 매개변수
 * @returns {Promise<any>} 응답의 data
 */
export async function apiGet(resource, params = {}) {
  if (!API_URL) throw new Error('API 주소가 설정되지 않았다');
  const url = new URL(API_URL);
  url.searchParams.set('resource', resource);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  // 로그인이 필요한 주소면 @connect에 없는 accounts.google.com으로 넘어가다 막혀 네트워크 오류로 던진다
  const res = await httpGet(url.href, { timeout: REQUEST_TIMEOUT_MS });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  // 액세스가 막힌 배포(또는 /dev 주소)는 구글 로그인 페이지(HTML)로 넘어간다
  if (/accounts\.google\.com/.test(res.finalUrl || '')) {
    throw new Error('구글 로그인 페이지로 넘어갔다 (스크립트 권한이 있는 계정으로 로그인 필요)');
  }
  const body = JSON.parse(res.responseText);
  if (!body || body.ok !== true) throw new Error(`서버 오류: ${(body && body.error) || '알 수 없는 응답'}`);
  return body.data;
}

/**
 * 리소스를 저장소에 캐시해 가며 불러온다. 저장해 둔 값이 있으면 먼저 넘기고,
 * 오래됐거나 없으면 서버에서 받아 다시 넘긴다 (onData가 두 번 호출될 수 있다).
 * 네트워크를 기다리지 않으므로 기능의 run()에서 바로 호출해도 된다.
 * 같은 리소스를 받는 중에 또 호출하면 그 요청의 응답을 함께 쓴다.
 *
 * @template T
 * @param {string} resource
 * @param {object} opts
 * @param {(data: T) => void} opts.onData
 * @param {(raw: any) => T} [opts.parse] 받은 data를 검사·정리한다. 던지면 받기 실패로 본다
 * @param {number} [opts.maxAge] 캐시 유효 시간(ms)
 * @param {AbortSignal} [opts.signal] 주면 abort될 때까지 저장해 둔 값이 바뀔 때마다(`refreshResource`, 다른 탭에서 받은 것 포함) onData를 다시 호출한다
 */
export function loadResource(resource, { onData, parse = (d) => d, maxAge = DEFAULT_MAX_AGE_MS, signal }) {
  const key = `cache:${resource}`;
  /** @type {{ savedAt: number, data: T } | undefined} */
  const cached = store.get(key);
  if (cached && 'data' in cached) onData(cached.data);
  if (signal) {
    // 저장소가 바뀌면 onData를 호출하므로, 아래에서 받은 값은 저장만 하고 직접 넘기지 않는다
    store.onChange(key, (value) => {
      if (!signal.aborted && value && typeof value === 'object' && 'data' in value) onData(/** @type {any} */ (value).data);
    }, signal);
  }
  if (cached && Date.now() - cached.savedAt < maxAge) return;

  // 받은 값의 정리·저장은 함께 쓰는 요청에서 한 번만 한다 (저장할 때마다 signal을 준 모든 기능의 onData가 불리므로)
  let request = inflight.get(resource);
  if (!request) {
    request = apiGet(resource)
      .then((raw) => {
        const data = parse(raw);
        store.set(key, { savedAt: Date.now(), data });
        log(`API 갱신: ${resource}`);
        return data;
      })
      .finally(() => inflight.delete(resource));
    inflight.set(resource, request);
  }
  request
    .then((data) => {
      if (!signal) onData(data);
    })
    .catch((e) => error(`API를 받지 못했다: ${resource}`, e));
}

/**
 * 저장해 둔 리소스를 버리고 서버에서 바로 새로 받는다 (설정 화면의 `새로 받기`).
 * 서버 캐시(gas/api.js, 매개변수가 resource 하나일 때만 씀)도 건너뛰도록 매개변수를 하나 더 붙인다.
 * 받은 값은 저장소에 넣으므로, signal을 주고 loadResource한 기능은 새 값을 받는다(다른 탭 포함).
 * 받지 못하면 저장해 둔 값은 그대로 두고 오류를 던진다.
 *
 * @template T
 * @param {string} resource
 * @param {(raw: any) => T} [parse] loadResource와 같은 정리 함수
 * @returns {Promise<T>}
 */
export async function refreshResource(resource, parse = (d) => d) {
  const data = parse(await apiGet(resource, { fresh: String(Date.now()) }));
  store.set(`cache:${resource}`, { savedAt: Date.now(), data });
  log(`API 새로 받음: ${resource}`);
  return data;
}
