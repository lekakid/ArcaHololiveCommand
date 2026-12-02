import { describe, expect, it } from 'vitest';
import { memberCandidate, memberGroups, memberLook } from './candidates.js';

const pekora = { id: 'usada-pekora', ko: '우사다 페코라', en: 'Usada Pekora', emoji: '👯', photo: 'https://pbs.twimg.com/a.jpg', twitter: ['usadapekora', 'pekora_sub'] };
/** @type {import('./search.js').SearchResult} */
const result = { item: pekora, label: '페코', name: '우사다 페코라', chip: '페코', hit: [0, 2] };

describe('memberCandidate', () => {
  it('옵션이 없으면 멤버 이모지와 멤버를 값으로', () => {
    expect(memberCandidate(result)).toEqual({
      label: '우사다 페코라',
      title: '페코',
      chip: '페코',
      hit: [0, 2],
      glyph: '👯',
      picture: undefined,
      detail: undefined,
      value: pekora,
      options: undefined,
    });
  });

  it('옵션으로 이미지·설명·값·두 번째 단계 후보를 정한다', () => {
    const c = memberCandidate(result, {
      glyph: () => '🐰',
      photo: (m) => m.photo,
      detail: (m) => `@${m.twitter[0]}`,
      value: (m) => m.twitter[0],
      options: (m) => m.twitter.map((t) => ({ label: t, value: t })),
    });
    expect(c).toMatchObject({
      glyph: '🐰',
      picture: 'https://pbs.twimg.com/a.jpg',
      detail: '@usadapekora',
      value: 'usadapekora',
      options: [
        { label: 'usadapekora', value: 'usadapekora' },
        { label: 'pekora_sub', value: 'pekora_sub' },
      ],
    });
  });
});

describe('memberLook', () => {
  it('사진 주소가 비었으면 picture는 undefined', () => {
    expect(memberLook({ ...pekora, photo: '' }, { photo: (m) => m.photo })).toEqual({ glyph: '👯', picture: undefined });
  });
});

describe('memberGroups', () => {
  it('그룹마다 후보로 바꾼다', () => {
    const groups = [{ name: '3기', results: [result] }, { name: '기타', results: [] }];
    expect(memberGroups(groups, { value: (m) => m.id })).toEqual({
      groups: [
        { name: '3기', candidates: [expect.objectContaining({ label: '우사다 페코라', value: 'usada-pekora' })] },
        { name: '기타', candidates: [] },
      ],
    });
  });
});
