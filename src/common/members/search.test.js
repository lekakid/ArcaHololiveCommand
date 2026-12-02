import { describe, expect, it } from 'vitest';
import { buildIndex, groupItems, search } from './search.js';

/** @returns {import('./data.js').Member} */
const member = (over) => ({
  id: '',
  ko: '',
  en: '',
  aliases: [],
  units: [],
  emoji: '',
  twitter: [],
  youtube: [],
  graduated: false,
  photo: '',
  ...over,
});

const pekora = member({ id: 'usada-pekora', ko: '우사다 페코라', en: 'Usada Pekora', aliases: ['페코'], units: ['3기', 'JP'] });
const marine = member({ id: 'houshou-marine', ko: '호쇼 마린', en: 'Houshou Marine', aliases: ['선장'], units: ['3기', 'JP'] });
const korone = member({ id: 'inugami-korone', ko: '이누가미 코로네', en: 'Inugami Korone', units: ['GAMERS', 'JP'] });
const fubuki = member({ id: 'shirakami-fubuki', ko: '시라카미 후부키', en: 'Shirakami Fubuki', units: ['1기', 'GAMERS', 'JP'] });

const names = (results) => results.map((r) => r.name);

describe('buildIndex', () => {
  it('한국어 이름·영어 이름·별명·유닛을 키로 만든다', () => {
    const [{ keys }] = buildIndex([pekora]);
    expect(keys.map((k) => k.label)).toEqual(['우사다 페코라', 'Usada Pekora', '페코', '3기', 'JP']);
    expect(keys[0]).toMatchObject({ text: '우사다페코라', words: ['우사다', '페코라'], main: true, unit: false, acronym: '' });
    expect(keys[1]).toMatchObject({ text: 'usadapekora', acronym: 'up', main: false });
    expect(keys[3]).toMatchObject({ unit: true });
  });

  it('빈 이름은 키로 만들지 않는다', () => {
    const [{ keys }] = buildIndex([member({ ko: '', en: 'Ina', aliases: [' '] })]);
    expect(keys.map((k) => k.label)).toEqual(['Ina']);
  });

  it('낱말 구분 기호로 나눈다', () => {
    const [{ keys }] = buildIndex([member({ en: 'Hakos-Baelz_x.y·z' })]);
    expect(keys[0].words).toEqual(['hakos', 'baelz', 'x', 'y', 'z']);
  });
});

describe('search', () => {
  const index = buildIndex([pekora, marine, korone, fubuki]);

  it('검색어가 없으면 원래 순서로 모두', () => {
    const results = search(index, '  ');
    expect(names(results)).toEqual(['우사다 페코라', '호쇼 마린', '이누가미 코로네', '시라카미 후부키']);
    expect(results[0]).toMatchObject({ label: '우사다 페코라', chip: '', hit: null });
  });

  it('맞는 멤버만 돌려준다', () => {
    expect(names(search(index, '마린'))).toEqual(['호쇼 마린']);
    expect(search(index, '없는멤버')).toEqual([]);
  });

  it('점수 순서: 완전 일치 → 앞부분 → 낱말 첫머리 → 두문자 → 중간 포함', () => {
    const a = member({ ko: '가나다라' }); // 중간 포함 (나다)
    const b = member({ ko: '가 나다' }); // 낱말 첫머리
    const c = member({ ko: '나다라' }); // 앞부분
    const d = member({ ko: '나다' }); // 완전 일치
    expect(names(search(buildIndex([a, b, c, d]), '나다'))).toEqual(['나다', '나다라', '가 나다', '가나다라']);
  });

  it('영어 두문자로 찾는다 (두 글자 이상)', () => {
    const r = search(index, 'up');
    expect(names(r)).toEqual(['우사다 페코라']);
    expect(r[0].chip).toBe('Usada Pekora');
    expect(r[0].hit).toBeNull();
  });

  it('두문자의 앞부분으로도 찾는다', () => {
    const three = buildIndex([member({ en: 'Kureiji Ollie Desu' })]);
    expect(search(three, 'ko')).toHaveLength(1);
    expect(search(three, 'kd')).toHaveLength(0);
  });

  it('같은 점수면 원래 순서를 지킨다', () => {
    expect(names(search(index, '3기'))).toEqual(['우사다 페코라', '호쇼 마린']);
  });

  it('유닛 키는 같은 단계의 이름 일치보다 뒤에 온다', () => {
    const gamer = member({ ko: 'GAMERS 팬' }); // 이름 앞부분 일치 (유닛 GAMERS도 앞부분 일치)
    const r = search(buildIndex([korone, gamer]), 'game');
    expect(names(r)).toEqual(['GAMERS 팬', '이누가미 코로네']);
  });

  it('한국어 이름으로 맞으면 chip이 없고 hit는 이름 안의 범위', () => {
    const [r] = search(index, '페코라');
    expect(r).toMatchObject({ name: '우사다 페코라', label: '우사다 페코라', chip: '', hit: [4, 3] });
  });

  it('별명으로 맞으면 chip에 별명', () => {
    const [r] = search(index, '선장');
    expect(r).toMatchObject({ name: '호쇼 마린', label: '선장', chip: '선장', hit: [0, 2] });
  });

  it('유닛으로 맞으면 label에 멤버 이름을 붙인다', () => {
    const [r] = search(index, 'gamers');
    expect(r).toMatchObject({ name: '이누가미 코로네', label: '이누가미 코로네 · GAMERS', chip: 'GAMERS', hit: [0, 6] });
  });

  it('초성 검색은 hit가 null', () => {
    const [r] = search(index, 'ㅎㅅ');
    expect(r.name).toBe('호쇼 마린');
    expect(r.hit).toBeNull();
  });

  it('대소문자·공백·NFC를 맞춘다', () => {
    expect(names(search(index, 'USADA  pek'))).toEqual(['우사다 페코라']);
    expect(names(search(index, '페코라'.normalize('NFD')))).toEqual(['우사다 페코라']);
    expect(names(search(index, '우사다페코라'))).toEqual(['우사다 페코라']);
  });

  it('조합 중인 마지막 글자로 찾는다', () => {
    expect(names(search(index, '마'))).toContain('호쇼 마린');
    expect(names(search(index, '페콜'))).toEqual(['우사다 페코라']);
  });

  it('한국어 이름이 없으면 영어 이름을 이름으로 쓴다', () => {
    const ina = member({ en: 'Ninomae Inanis' });
    const [r] = search(buildIndex([ina]), 'ina');
    expect(r.name).toBe('Ninomae Inanis');
  });

  it('최대 100개까지 돌려준다', () => {
    const many = buildIndex(Array.from({ length: 150 }, (_, i) => member({ ko: `멤버${i}` })));
    expect(search(many, '멤버')).toHaveLength(100);
    expect(search(many, '')).toHaveLength(100);
  });
});

describe('groupItems', () => {
  it('첫 유닛을 그룹 제목으로, 처음 나온 순서대로 묶는다', () => {
    const groups = groupItems(buildIndex([pekora, korone, fubuki, marine]));
    expect(groups.map((g) => g.name)).toEqual(['3기', 'GAMERS', '1기']);
    expect(groups.map((g) => names(g.results))).toEqual([
      ['우사다 페코라', '호쇼 마린'],
      ['이누가미 코로네', '시라카미 후부키'],
      ['시라카미 후부키'],
    ]);
  });

  it('첫 유닛이 아닌 유닛은 그룹을 만들지 않고, 유닛이 없으면 기타로', () => {
    const none = member({ ko: '무소속' });
    const groups = groupItems(buildIndex([pekora, none]));
    expect(groups.map((g) => g.name)).toEqual(['3기', '기타']); // pekora의 JP는 제목이 아니다
    expect(names(groups[1].results)).toEqual(['무소속']);
  });

  it('같은 유닛이 두 번 있어도 한 번만 넣는다', () => {
    const dup = member({ ko: '중복', units: ['3기', '3기'] });
    const [g] = groupItems(buildIndex([dup]));
    expect(names(g.results)).toEqual(['중복']);
  });

  it('기타가 없으면 기타 그룹을 만들지 않는다', () => {
    expect(groupItems(buildIndex([pekora])).map((g) => g.name)).toEqual(['3기']);
  });

  it('결과는 hit·chip 없는 기본 결과', () => {
    const [g] = groupItems(buildIndex([pekora]));
    expect(g.results[0]).toEqual({ item: pekora, label: '우사다 페코라', name: '우사다 페코라', chip: '', hit: null });
  });
});
