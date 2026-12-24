import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GM_getValue, GM_setValue, resetGM, setXhrHandler } from '$';
import members from './index.js';

const CACHE_KEY = 'api:cache:members';
const refresh = members.actions.find((a) => a.key === 'refresh');

/** 다음 요청에 돌려줄 응답 (Error면 네트워크 오류) */
let reply;

beforeEach(() => {
  resetGM();
  setXhrHandler((details) => {
    const res = reply;
    setTimeout(() => (res instanceof Error ? details.onerror({ error: res.message }) : details.onload(res)), 0);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('공통 설정: 멤버 목록 새로 받기', () => {
  it('새로 받으면 인원수를 알리고 저장한다', async () => {
    GM_setValue(CACHE_KEY, { savedAt: Date.now(), data: [] });
    reply = { status: 200, finalUrl: '', responseText: JSON.stringify({ ok: true, data: [{ ko: '우사다 페코라' }, { ko: '호쇼 마린' }] }) };
    await expect(refresh.run()).resolves.toBe('멤버 목록을 새로 받았습니다 (2명)');
    expect(GM_getValue(CACHE_KEY).data.map((m) => m.ko)).toEqual(['우사다 페코라', '호쇼 마린']);
  });

  it('서버를 못 받으면 던지고 저장해 둔 목록은 남는다', async () => {
    const saved = { savedAt: 1, data: [{ ko: '저장해 둔 멤버' }] };
    GM_setValue(CACHE_KEY, saved);
    reply = new Error('끊김');
    await expect(refresh.run()).rejects.toThrow('끊김');
    expect(GM_getValue(CACHE_KEY)).toEqual(saved);
  });
});
