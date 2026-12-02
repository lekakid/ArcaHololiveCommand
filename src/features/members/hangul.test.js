import { describe, expect, it } from 'vitest';
import { matchAt } from './hangul.js';

describe('matchAt', () => {
  it('글자 그대로 앞부분이 맞으면 참', () => {
    expect(matchAt('페코라', '페코')).toBe(true);
    expect(matchAt('페코라', '페코라')).toBe(true);
    expect(matchAt('페코라', '코라')).toBe(false);
  });

  it('빈 검색어는 늘 맞는다', () => {
    expect(matchAt('페코라', '')).toBe(true);
  });

  it('검색어가 본문보다 길면 거짓', () => {
    expect(matchAt('페코', '페코라')).toBe(false);
    expect(matchAt('', '페')).toBe(false);
  });

  it('초성으로 맞춘다', () => {
    expect(matchAt('페코라', 'ㅍㅋㄹ')).toBe(true);
    expect(matchAt('페코라', 'ㅍ코')).toBe(true);
    expect(matchAt('페코라', 'ㅋ')).toBe(false);
  });

  it('쌍자음 초성은 홑자음과 구분한다', () => {
    expect(matchAt('까마', 'ㄲ')).toBe(true);
    expect(matchAt('까마', 'ㄱ')).toBe(false);
  });

  it('초성 자모는 본문 자모와도 맞는다', () => {
    expect(matchAt('ㅋㅋ', 'ㅋ')).toBe(true);
  });

  describe('조합 중인 마지막 글자', () => {
    it('받침을 아직 안 쳤다: 페 → 펙', () => {
      expect(matchAt('펙', '페')).toBe(true);
    });

    it('겹받침의 앞부분까지 쳤다: 달 → 닭', () => {
      expect(matchAt('닭', '달')).toBe(true);
    });

    it('받침이 다음 글자의 초성으로 넘어간다: 펰 → 페코', () => {
      expect(matchAt('페코라', '펰')).toBe(true);
      expect(matchAt('페코라', '페콜')).toBe(true);
    });

    it('겹받침의 뒷부분이 다음 글자의 초성으로 넘어간다: 닭 → 달기', () => {
      expect(matchAt('달기', '닭')).toBe(true);
    });

    it('넘어갈 초성이 다음 글자와 다르면 거짓', () => {
      expect(matchAt('페라', '펰')).toBe(false);
      expect(matchAt('달마', '닭')).toBe(false);
    });

    it('다음 글자가 없으면 거짓', () => {
      expect(matchAt('페', '펰')).toBe(false);
    });

    it('모음이나 초성이 다르면 거짓', () => {
      expect(matchAt('펙', '파')).toBe(false);
      expect(matchAt('펙', '베')).toBe(false);
    });

    it('받침이 다르면 거짓', () => {
      expect(matchAt('펙', '펜')).toBe(false);
    });

    it('마지막 글자가 아니면 조합 중으로 보지 않는다', () => {
      expect(matchAt('펙코', '페코')).toBe(false);
    });
  });

  it('start 위치부터 맞춘다', () => {
    expect(matchAt('우사다페코라', '페코', 3)).toBe(true);
    expect(matchAt('우사다페코라', 'ㅍㅋ', 3)).toBe(true);
    expect(matchAt('우사다페코라', '페코', 2)).toBe(false);
  });

  it('한글이 아닌 글자는 그대로 비교한다', () => {
    expect(matchAt('pekora', 'pek')).toBe(true);
    expect(matchAt('pekora', 'pak')).toBe(false);
    expect(matchAt('3기', '3')).toBe(true);
  });
});
