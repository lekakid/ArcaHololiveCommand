import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GM_getValue, GM_setValue, emitRemoteChange, resetGM, setXhrHandler } from '$';
import { apiGet, isApiConfigured, loadResource, refreshResource } from './gas.js';

const CACHE_KEY = 'api:cache:members';
const HOUR = 60 * 60 * 1000;

/** 받은 요청 주소 */
let requests;
/** 다음 요청에 돌려줄 응답 (함수면 요청 주소로 만든다) */
let reply;

/** 모든 응답·then이 끝날 때까지 */
const flush = () => new Promise((r) => setTimeout(r, 0));

const okBody = (data) => ({ status: 200, finalUrl: '', responseText: JSON.stringify({ ok: true, data }) });

beforeEach(() => {
  resetGM();
  requests = [];
  reply = okBody(['fresh']);
  setXhrHandler((details) => {
    requests.push(new URL(details.url));
    const res = typeof reply === 'function' ? reply(details.url) : reply;
    setTimeout(() => (res instanceof Error ? details.onerror({ error: res.message }) : details.onload(res)), 0);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('서버 주소가 설정돼 있다', () => {
  expect(isApiConfigured()).toBe(true);
});

describe('apiGet', () => {
  it('resource와 매개변수를 붙여 /exec로 묻고 data를 돌려준다', async () => {
    reply = okBody({ a: 1 });
    await expect(apiGet('members', { x: 'y' })).resolves.toEqual({ a: 1 });
    const [url] = requests;
    expect(url.pathname).toMatch(/\/macros\/s\/[^/]+\/exec$/);
    expect(Object.fromEntries(url.searchParams)).toEqual({ resource: 'members', x: 'y' });
  });

  it('200이 아니면 던진다', async () => {
    reply = { status: 500, finalUrl: '', responseText: '' };
    await expect(apiGet('members')).rejects.toThrow('HTTP 500');
  });

  it('구글 로그인 페이지로 넘어가면 던진다', async () => {
    reply = { status: 200, finalUrl: 'https://accounts.google.com/ServiceLogin?x', responseText: '<html>' };
    await expect(apiGet('members')).rejects.toThrow('구글 로그인 페이지');
  });

  it('서버가 오류를 돌려주면 그 오류로 던진다', async () => {
    reply = { status: 200, finalUrl: '', responseText: JSON.stringify({ ok: false, error: '시트 없음' }) };
    await expect(apiGet('members')).rejects.toThrow('서버 오류: 시트 없음');
    reply = { status: 200, finalUrl: '', responseText: 'null' };
    await expect(apiGet('members')).rejects.toThrow('알 수 없는 응답');
  });

  it('JSON이 아니면 던진다', async () => {
    reply = { status: 200, finalUrl: '', responseText: '<html>' };
    await expect(apiGet('members')).rejects.toThrow();
  });

  it('네트워크 오류면 던진다', async () => {
    reply = new Error('끊김');
    await expect(apiGet('members')).rejects.toThrow('네트워크 오류: 끊김');
  });
});

describe('loadResource', () => {
  it('저장해 둔 값이 없으면 받아서 정리·저장하고 넘긴다', async () => {
    const onData = vi.fn();
    loadResource('members', { onData, parse: (d) => d.map((x) => x.toUpperCase()) });
    expect(onData).not.toHaveBeenCalled();
    await flush();
    expect(onData.mock.calls).toEqual([[['FRESH']]]);
    expect(GM_getValue(CACHE_KEY)).toMatchObject({ data: ['FRESH'], savedAt: expect.any(Number) });
  });

  it('저장해 둔 값이 새것이면 바로 넘기고 서버에 묻지 않는다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: Date.now() - HOUR, data: ['cached'] });
    const onData = vi.fn();
    loadResource('members', { onData });
    expect(onData.mock.calls).toEqual([[['cached']]]);
    await flush();
    expect(requests).toHaveLength(0);
    expect(onData).toHaveBeenCalledTimes(1);
  });

  it('저장해 둔 값이 오래됐으면 먼저 넘기고, 새로 받아 다시 넘긴다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: Date.now() - 7 * HOUR, data: ['cached'] });
    const onData = vi.fn();
    loadResource('members', { onData });
    await flush();
    expect(onData.mock.calls).toEqual([[['cached']], [['fresh']]]);
  });

  it('maxAge로 유효 시간을 정한다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: Date.now() - 2 * HOUR, data: ['cached'] });
    loadResource('members', { onData: () => {}, maxAge: HOUR });
    await flush();
    expect(requests).toHaveLength(1);
  });

  it('받는 중에 또 부르면 요청을 한 번만 보내고 함께 쓴다', async () => {
    const parse = vi.fn((d) => d);
    const a = vi.fn();
    const b = vi.fn();
    loadResource('members', { onData: a, parse });
    loadResource('members', { onData: b, parse });
    await flush();
    expect(requests).toHaveLength(1);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(a.mock.calls).toEqual([[['fresh']]]);
    expect(b.mock.calls).toEqual([[['fresh']]]);

    // 끝난 뒤에는 다시 묻는다 (maxAge 0)
    loadResource('members', { onData: () => {}, maxAge: 0 });
    await flush();
    expect(requests).toHaveLength(2);
  });

  it('리소스가 다르면 따로 묻는다', async () => {
    loadResource('members', { onData: () => {} });
    loadResource('exchange', { onData: () => {} });
    await flush();
    expect(requests.map((u) => u.searchParams.get('resource')).sort()).toEqual(['exchange', 'members']);
  });

  it('정리 함수가 던지면 넘기지도 저장하지도 않고 오류만 남긴다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: 0, data: ['cached'] });
    const onData = vi.fn();
    loadResource('members', {
      onData,
      parse: () => {
        throw new Error('형식 틀림');
      },
    });
    await flush();
    expect(onData.mock.calls).toEqual([[['cached']]]);
    expect(GM_getValue(CACHE_KEY).data).toEqual(['cached']);
    expect(console.error).toHaveBeenCalledWith('[HololiveCommand]', 'API를 받지 못했다: members', expect.any(Error));
  });

  it('받지 못하면 오류만 남긴다', async () => {
    reply = { status: 500, finalUrl: '', responseText: '' };
    const onData = vi.fn();
    loadResource('members', { onData });
    await flush();
    expect(onData).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  describe('signal을 주면', () => {
    it('새로 받은 값은 저장소 변경으로 한 번만 넘긴다', async () => {
      const onData = vi.fn();
      loadResource('members', { onData, signal: new AbortController().signal });
      await flush();
      expect(onData.mock.calls).toEqual([[['fresh']]]);
    });

    it('다른 탭에서 받은 값도 넘기고, abort하면 멈춘다', async () => {
      GM_setValue(CACHE_KEY, { savedAt: Date.now(), data: ['cached'] });
      const onData = vi.fn();
      const ac = new AbortController();
      loadResource('members', { onData, signal: ac.signal });

      emitRemoteChange(CACHE_KEY, { savedAt: Date.now(), data: ['other-tab'] });
      emitRemoteChange(CACHE_KEY, undefined); // 지워졌으면 넘기지 않는다
      ac.abort();
      emitRemoteChange(CACHE_KEY, { savedAt: Date.now(), data: ['after-abort'] });

      expect(onData.mock.calls).toEqual([[['cached']], [['other-tab']]]);
    });

    it('refreshResource로 새로 받으면 넘긴다', async () => {
      GM_setValue(CACHE_KEY, { savedAt: Date.now(), data: ['cached'] });
      const onData = vi.fn();
      loadResource('members', { onData, signal: new AbortController().signal });
      await refreshResource('members');
      expect(onData.mock.calls).toEqual([[['cached']], [['fresh']]]);
    });
  });
});

describe('refreshResource', () => {
  it('서버 캐시를 건너뛰는 매개변수를 붙여 받고, 정리해 저장한다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: Date.now(), data: ['cached'] });
    await expect(refreshResource('members', (d) => d.length)).resolves.toBe(1);
    expect(requests[0].searchParams.get('fresh')).toMatch(/^\d+$/);
    expect(GM_getValue(CACHE_KEY).data).toBe(1);
  });

  it('받지 못하면 저장해 둔 값은 두고 던진다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: 1, data: ['cached'] });
    reply = new Error('끊김');
    await expect(refreshResource('members')).rejects.toThrow('끊김');
    expect(GM_getValue(CACHE_KEY)).toEqual({ savedAt: 1, data: ['cached'] });
  });
});
