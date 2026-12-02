import { describe, expect, it, vi } from 'vitest';

// 아카커맨드 클라이언트는 이 테스트에서 쓰지 않는다
vi.mock('../client.js', () => ({ client: {}, PAGE: {} }));

const { calculate, baseRates, sanitize } = await import('./exchange.js');

const rate = { date: '2026-12-01', jpy: 9.3 };

describe('calculate', () => {
  it('금액이 없으면 현재 환율', () => {
    expect(calculate('', rate, 'result')).toEqual(baseRates(rate));
  });

  it('금액으로 읽지 못하면 힌트', () => {
    expect(calculate('abc', rate, 'result')).toEqual({ hint: "'abc'을(를) 금액으로 읽지 못했습니다" });
  });

  it('환율을 아직 받지 못했으면 힌트', () => {
    expect(calculate('1500원', null, 'result').hint).toMatch(/환율을 아직 받지 못했습니다/);
    expect(calculate('', null, 'result').hint).toMatch(/환율을 아직 받지 못했습니다/);
  });

  it('엔 → 원', () => {
    expect(calculate('1000엔', rate, 'result')).toEqual({
      results: [{ glyph: '₩', label: '1,000엔 → 9,300원', detail: '100엔 = 930.00원 · 2026-12-01 기준', text: '9,300원' }],
    });
  });

  it('원 → 엔', () => {
    const { results } = calculate('15000원', rate, 'result');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ glyph: '¥', label: '15,000원 → 1,613엔', text: '1,613엔' });
  });

  it('결과 형식에 따라 쓸 글자가 다르다', () => {
    expect(calculate('1000엔', rate, 'paren').results[0].text).toBe('1,000엔(9,300원)');
    expect(calculate('1000엔', rate, 'arrow').results[0].text).toBe('1,000엔 → 9,300원');
  });

  it('단위가 없으면 엔 → 원을 먼저, 두 방향 모두', () => {
    const { results } = calculate('1000', rate, 'result');
    expect(results.map((r) => r.label)).toEqual(['1,000엔 → 9,300원', '1,000원 → 108엔']);
  });
});

describe('baseRates', () => {
  it('100엔·100원 기준 환율을 소수 둘째 자리까지', () => {
    const { results } = baseRates(rate);
    expect(results.map((r) => r.text)).toEqual(['100엔 = 930.00원', '100원 = 10.75엔']);
    expect(results[0]).toMatchObject({ glyph: '₩', label: '100엔 = 930.00원', detail: '2026-12-01 기준 · 금액을 넣으면 계산 (예: 1500원)' });
  });
});

describe('sanitize', () => {
  it('엔화 환율과 날짜를 꺼낸다', () => {
    expect(sanitize({ date: '2026-12-01', rates: { JPY: '9.3', USD: 1400 } })).toEqual(rate);
  });

  it('날짜가 없으면 빈 문자열', () => {
    expect(sanitize({ rates: { JPY: 9.3 } })).toEqual({ date: '', jpy: 9.3 });
  });

  it.each([null, {}, { rates: {} }, { rates: { JPY: 0 } }, { rates: { JPY: -1 } }, { rates: { JPY: 'abc' } }])(
    '엔화 환율이 없으면 던진다: %j',
    (data) => {
      expect(() => sanitize(data)).toThrow('엔화 환율이 없다');
    },
  );
});
