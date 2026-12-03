import { loadResource } from '../../server/gas.js';

/**
 * 기타 화자 프리셋 (서버 리소스 `presets`, gas/presets.js). 대화문 에디터의 리스너 피커 맨 위 `프리셋` 묶음에 보인다.
 *
 * @typedef {object} Preset
 * @property {string} name      대화문에 적힐 화자 이름
 * @property {string} emoji     이모지 (없으면 '', 쓰는 쪽이 기본 아이콘을 쓴다)
 * @property {string[]} aliases 피커에서 찾을 다른 이름
 */

/** 서버 응답에서 형식이 맞는 항목만 남긴다. 이름이 같은 항목은 앞의 것만 @returns {Preset[]} */
export function sanitizePresets(items) {
  if (!Array.isArray(items)) throw new Error('presets 응답이 배열이 아니다');
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const seen = new Set();
  /** @type {Preset[]} */
  const presets = [];
  for (const it of items) {
    const name = str(it?.name);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    presets.push({
      name,
      emoji: str(it.emoji),
      aliases: Array.isArray(it.aliases) ? it.aliases.map(str).filter(Boolean) : [],
    });
  }
  return presets;
}

/**
 * 프리셋을 불러온다. 저장해 둔 목록이 있으면 먼저 넘기고 새로 받으면 다시 넘긴다
 * @param {(presets: Preset[]) => void} onPresets
 * @param {AbortSignal} signal 명령어를 등록한 signal
 */
export function loadPresets(onPresets, signal) {
  loadResource('presets', { parse: sanitizePresets, onData: onPresets, signal });
}
