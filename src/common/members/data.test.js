import { describe, expect, it } from 'vitest';
import { filterGraduated, sanitize, twitterUrl, youtubeUrl } from './data.js';

describe('sanitize', () => {
  const full = {
    id: 'usada-pekora',
    ko: '우사다 페코라',
    en: 'Usada Pekora',
    aliases: ['페코', 3, ''],
    units: ['3기'],
    emoji: '👯',
    twitter: ['usadapekora', 'bad handle', 'a_very_long_handle_name'],
    youtube: ['@usadapekora', 'UC1DCedRgGHBdm81E1llLhOQ', 'UCshort', '@a', 'http://x'],
    graduated: true,
    photo: 'https://yt3.googleusercontent.com/abc=s176',
    fans: ['노우사기동맹', 1, ''],
    fansEmoji: '🐇',
  };

  it('형식이 맞는 값만 남긴다', () => {
    expect(sanitize([full])).toEqual([
      {
        id: 'usada-pekora',
        ko: '우사다 페코라',
        en: 'Usada Pekora',
        aliases: ['페코'],
        units: ['3기'],
        emoji: '👯',
        twitter: ['usadapekora'],
        youtube: ['@usadapekora', 'UC1DCedRgGHBdm81E1llLhOQ'],
        graduated: true,
        photo: 'https://yt3.googleusercontent.com/abc=s176',
        fans: ['노우사기동맹'],
        fansEmoji: '🐇',
      },
    ]);
  });

  it('빠지거나 잘못된 필드는 빈 값으로 채운다', () => {
    expect(sanitize([{ ko: '이름만', aliases: 'x', graduated: 'true' }])).toEqual([
      { id: '', ko: '이름만', en: '', aliases: [], units: [], emoji: '', twitter: [], youtube: [], graduated: false, photo: '', fans: [], fansEmoji: '' },
    ]);
  });

  it.each(['Usada-Pekora', 'usada_pekora', '-pekora', 'pekora-', 'usada--pekora'])('아이디 형식이 틀리면 빈 문자열: %s', (id) => {
    expect(sanitize([{ ko: 'a', id }])[0].id).toBe('');
  });

  it.each([
    'http://pbs.twimg.com/a.jpg',
    'https://example.com/a.jpg',
    'https://pbs.twimg.com/a b.jpg',
    'https://pbs.twimg.com/a".jpg',
    'javascript:alert(1)',
  ])('받지 않는 사진 주소는 버린다: %s', (photo) => {
    expect(sanitize([{ ko: 'a', photo }])[0].photo).toBe('');
  });

  it('한국어·영어 이름이 모두 없는 항목은 뺀다', () => {
    expect(sanitize([null, {}, { ko: '' }, { en: 1 }, { en: 'Ina' }]).map((m) => m.en)).toEqual(['Ina']);
  });

  it('배열이 아니면 던진다', () => {
    expect(() => sanitize({})).toThrow('배열이 아니다');
  });
});

describe('filterGraduated', () => {
  const list = [{ ko: 'a', graduated: false }, { ko: 'b', graduated: true }];

  it('include가 거짓이면 졸업 멤버를 뺀다', () => {
    expect(filterGraduated(list, false).map((m) => m.ko)).toEqual(['a']);
  });

  it('include가 참이면 그대로', () => {
    expect(filterGraduated(list, true)).toBe(list);
  });
});

describe('주소', () => {
  it('트위터', () => {
    expect(twitterUrl('usadapekora')).toBe('https://x.com/usadapekora');
    expect(twitterUrl('usadapekora', 'twitter.com')).toBe('https://twitter.com/usadapekora');
  });

  it('유튜브 핸들은 /@핸들, 채널 ID는 /channel/ID', () => {
    expect(youtubeUrl('@usadapekora')).toBe('https://www.youtube.com/@usadapekora');
    expect(youtubeUrl('@페코라')).toBe('https://www.youtube.com/@%ED%8E%98%EC%BD%94%EB%9D%BC');
    expect(youtubeUrl('UC1DCedRgGHBdm81E1llLhOQ')).toBe('https://www.youtube.com/channel/UC1DCedRgGHBdm81E1llLhOQ');
  });
});
