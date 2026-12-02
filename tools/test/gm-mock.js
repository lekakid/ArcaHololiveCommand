/**
 * 유닛 테스트용 가짜 GM API (vitest.config.js에서 `$`를 이 파일로 바꾼다).
 * 값은 메모리에만 두고, 테스트마다 `resetGM()`으로 비운다.
 * 다른 탭에서 값이 바뀐 것은 `emitRemoteChange(name, value)`로 흉내 낸다.
 */

/** @type {Map<string, unknown>} */
const values = new Map();
/** @type {Map<number, { name: string, fn: Function }>} */
const listeners = new Map();
let nextId = 1;

const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function notify(name, oldValue, newValue, remote) {
  for (const l of [...listeners.values()]) if (l.name === name) l.fn(name, oldValue, newValue, remote);
}

export function GM_getValue(name, fallback) {
  return values.has(name) ? clone(values.get(name)) : fallback;
}

export function GM_setValue(name, value) {
  const old = values.get(name);
  values.set(name, clone(value));
  notify(name, old, clone(value), false);
}

export function GM_deleteValue(name) {
  const old = values.get(name);
  values.delete(name);
  notify(name, old, undefined, false);
}

export function GM_addValueChangeListener(name, fn) {
  const id = nextId++;
  listeners.set(id, { name, fn });
  return id;
}

export function GM_removeValueChangeListener(id) {
  listeners.delete(id);
}

/** 테스트에서 httpGet 응답을 정한다. 부를 때마다 `handler(details)`를 부른다 */
export const GM_xmlhttpRequest = (details) => xhrHandler(details);
let xhrHandler = () => {
  throw new Error('GM_xmlhttpRequest: 테스트에서 setXhrHandler로 응답을 정해야 한다');
};
/** @param {(details: any) => void} handler */
export const setXhrHandler = (handler) => {
  xhrHandler = handler;
};

/** 저장된 값·리스너를 모두 비운다 */
export function resetGM() {
  values.clear();
  listeners.clear();
}

/** 다른 탭에서 값이 바뀐 것처럼 저장하고 알린다 */
export function emitRemoteChange(name, value) {
  const old = values.get(name);
  values.set(name, clone(value));
  notify(name, old, clone(value), true);
}

/** 저장된 원래 키·값 (`<namespace>:<key>`) */
export const rawGM = () => Object.fromEntries(values);
