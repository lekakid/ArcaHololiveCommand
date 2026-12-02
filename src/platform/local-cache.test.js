import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalCache } from './local-cache.js';

/** 메모리에 두는 localStorage */
function memoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    keys: () => [...map.keys()],
  };
}

/** 모든 접근에서 던지는 localStorage (차단·사생활 모드·용량 초과) */
const throwingStorage = new Proxy(
  {},
  {
    get() {
      throw new Error('SecurityError');
    },
  },
);

let storage;
beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createLocalCache', () => {
  it('키 앞에 스크립트·namespace 접두어를 붙인다', () => {
    const cache = createLocalCache('photo');
    expect(cache.set('a', '1')).toBe(true);
    expect(storage.getItem('ArcaHololiveCommand:photo:a')).toBe('1');
    expect(cache.get('a')).toBe('1');
  });

  it('없으면 null', () => {
    expect(createLocalCache('photo').get('none')).toBeNull();
  });

  it('namespace끼리 겹치지 않는다', () => {
    createLocalCache('photo').set('a', '1');
    expect(createLocalCache('twemoji').get('a')).toBeNull();
  });

  it('remove', () => {
    const cache = createLocalCache('photo');
    cache.set('a', '1');
    cache.remove('a');
    expect(cache.get('a')).toBeNull();
  });

  it('prune은 이 namespace에서 keep이 거짓인 키만 지운다', () => {
    const cache = createLocalCache('twemoji');
    cache.set('17.0.2/1f600', 'new');
    cache.set('16.0.1/1f600', 'old');
    cache.set('16.0.1/1f601', 'old');
    createLocalCache('photo').set('16.0.1/x', 'other');
    storage.setItem('site-key', 'site');

    const keep = vi.fn((key) => key.startsWith('17.0.2/'));
    cache.prune(keep);

    expect(storage.keys().sort()).toEqual(['ArcaHololiveCommand:photo:16.0.1/x', 'ArcaHololiveCommand:twemoji:17.0.2/1f600', 'site-key']);
    expect(keep).toHaveBeenCalledWith('16.0.1/1f600'); // 접두어를 뺀 키
  });

  it('저장소를 못 쓰면 던지지 않는다', () => {
    vi.stubGlobal('localStorage', throwingStorage);
    const cache = createLocalCache('photo');
    expect(cache.get('a')).toBeNull();
    expect(cache.set('a', '1')).toBe(false);
    expect(() => cache.remove('a')).not.toThrow();
    expect(() => cache.prune(() => false)).not.toThrow();
  });
});
