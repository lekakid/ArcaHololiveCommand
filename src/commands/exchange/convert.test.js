import { describe, expect, it } from 'vitest';
import { convert, parseAmount } from './convert.js';

describe('parseAmount', () => {
  it.each([
    ['1500원', 1500, 'KRW'],
    ['1,500 원', 1500, 'KRW'],
    ['1500krw', 1500, 'KRW'],
    ['1500 KRW', 1500, 'KRW'],
    ['₩1500', 1500, 'KRW'],
    ['￦1500', 1500, 'KRW'],
    ['1500엔', 1500, 'JPY'],
    ['1500JPY', 1500, 'JPY'],
    ['1500円', 1500, 'JPY'],
    ['¥1500', 1500, 'JPY'],
    ['￥ 1,500', 1500, 'JPY'],
    ['1500', 1500, null],
    ['12.5엔', 12.5, 'JPY'],
  ])('%s → %d %s', (text, value, currency) => {
    expect(parseAmount(text)).toEqual({ value, currency });
  });

  it.each([
    ['3만원', 30000],
    ['1만5천원', 15000],
    ['1.5만원', 15000],
    ['2천', 2000],
    ['1억', 1e8],
    ['1억2천', 100002000],
  ])('천·만·억 단위: %s → %d', (text, value) => {
    expect(parseAmount(text)?.value).toBe(value);
  });

  it.each(['', '원', '만원', 'abc', '1500달러', '-100원', '0원', '0', '원1500원', '¥1500엔', '1.원'])(
    '읽지 못하면 null: %j',
    (text) => {
      expect(parseAmount(text)).toBeNull();
    },
  );
});

describe('convert', () => {
  const JPY = 9.3; // 1엔당 원

  it('엔 → 원 (원은 정수)', () => {
    expect(convert(1000, 'JPY', JPY)).toEqual({ fromText: '1,000엔', toText: '9,300원', rateText: '930.00' });
    expect(convert(1, 'JPY', 9.346)).toMatchObject({ toText: '9원', rateText: '934.60' });
  });

  it('원 → 엔 (100엔 이상은 정수)', () => {
    expect(convert(15000, 'KRW', JPY)).toMatchObject({ fromText: '15,000원', toText: '1,613엔' });
  });

  it('원 → 엔 (100엔 미만은 소수 한 자리)', () => {
    expect(convert(500, 'KRW', JPY).toText).toBe('53.8엔');
    expect(convert(93, 'KRW', JPY).toText).toBe('10엔');
  });

  it('엔 금액 자체도 100엔 미만이면 소수 한 자리', () => {
    expect(convert(12.5, 'JPY', JPY).fromText).toBe('12.5엔');
  });
});
