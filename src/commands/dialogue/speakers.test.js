import { describe, expect, it } from 'vitest';
import { addToCast, castIndex, emojiOfName, neighborInCast, removeFromCast, replaceInCast, sameSpeaker, splitName } from './speakers.js';

const pekora = { id: 'pekora', emoji: '👯', name: '페코라' };
const marine = { id: 'marine', emoji: '🏴‍☠️', name: '마린' };
const manager = { id: '', emoji: '👔', name: '매니저', other: true };
const cast = [pekora, manager, marine];

describe('sameSpeaker', () => {
  it('멤버는 아이디로 본다', () => {
    expect(sameSpeaker(pekora, { ...pekora, emoji: '🥕', name: '페코짱' })).toBe(true);
    expect(sameSpeaker(pekora, marine)).toBe(false);
  });
  it('아이디가 없으면 이모지·이름으로 본다', () => {
    expect(sameSpeaker({ ...pekora, id: '' }, pekora)).toBe(true);
  });
  it('기타 화자는 멤버와 다르고, 사진이 다르면 다른 화자다 (조회 키는 보지 않는다)', () => {
    expect(sameSpeaker(manager, { id: '', emoji: '👔', name: '매니저' })).toBe(false);
    expect(sameSpeaker({ ...manager, photo: 'a.jpg?key=1' }, { ...manager, photo: 'a.jpg?key=2' })).toBe(true);
    expect(sameSpeaker({ ...manager, photo: 'a.jpg' }, manager)).toBe(false);
  });
});

describe('cast', () => {
  it('없는 화자만 끝에 더한다', () => {
    expect(addToCast([pekora], pekora)).toEqual([pekora]);
    expect(addToCast([pekora], manager)).toEqual([pekora, manager]);
  });
  it('뺀다', () => {
    expect(removeFromCast(cast, manager)).toEqual([pekora, marine]);
  });
  it('그 자리에서 바꾼다', () => {
    const staff = { ...manager, name: '스태프' };
    expect(replaceInCast(cast, manager, staff)).toEqual([pekora, staff, marine]);
  });
  it('바꿀 화자가 이미 있으면 겹치지 않게 한다', () => {
    expect(replaceInCast(cast, manager, marine)).toEqual([pekora, marine]);
    expect(replaceInCast(cast, marine, pekora)).toEqual([manager, pekora]);
  });
  it('바꾸기 전 화자가 없으면 더한다', () => {
    expect(replaceInCast([pekora], manager, marine)).toEqual([pekora, marine]);
  });
  it('다음·이전으로 돈다', () => {
    expect(neighborInCast(cast, pekora, 1)).toBe(manager);
    expect(neighborInCast(cast, pekora, -1)).toBe(marine);
    expect(neighborInCast(cast, marine, 1)).toBe(pekora);
    expect(neighborInCast(cast, null, 1)).toBe(pekora);
    expect(neighborInCast([], pekora, 1)).toBeNull();
    expect(castIndex(cast, null)).toBe(-1);
  });
});

describe('splitName', () => {
  it('맨 앞 이모지를 떼어 낸다', () => {
    expect(splitName('🍕 피자집')).toEqual({ emoji: '🍕', name: '피자집' });
    expect(splitName('🏴‍☠️선장')).toEqual({ emoji: '🏴‍☠️', name: '선장' });
    expect(splitName(' 🇰🇷 ')).toEqual({ emoji: '🇰🇷', name: '' });
  });
  it('이모지로 시작하지 않으면 그대로', () => {
    expect(splitName(' 피자집 🍕 ')).toEqual({ emoji: '', name: '피자집 🍕' });
    expect(splitName('1번')).toEqual({ emoji: '', name: '1번' });
    expect(splitName('')).toEqual({ emoji: '', name: '' });
  });
});

it('emojiOfName: 이름이 똑같을 때만', () => {
  const list = [{ name: '매니저', emoji: '👔' }];
  expect(emojiOfName(list, '매니저')).toBe('👔');
  expect(emojiOfName(list, '매니')).toBe('');
});
