/**
 * 대화문 에디터의 화자 계산 (DOM·client를 쓰지 않는다).
 * `이 대화의 화자`(cast)는 멤버와 기타 화자를 더한 순서대로 담은 목록이고, 새 줄·Shift+←→의 순환 순서다.
 *
 * @typedef {{ id: string, emoji: string, name: string, other?: boolean, photo?: string }} Speaker  id는 멤버 아이디 (모르면 ''), name은 멤버 이름, other는 기타 화자인지.
 *   photo는 기타 화자의 사진: 이번에 고른 사진의 키(`local:<JPEG의 SHA-256>`) 또는 본문에 이미 있는 이미지 주소
 */

/** 아이콘을 고르지 않은 기타 화자의 이모지 */
export const OTHER_EMOJI = '👤';
/** 이번에 고른 사진의 키 앞부분. 콜론이 있어 멤버 아이디와 겹치지 않는다 */
export const LOCAL_PHOTO = 'local:';

/** 비교할 사진. 이미지 주소의 조회 키(expires·key)는 같은 사진이라도 다를 수 있어 뺀다 @param {Speaker} s */
const photoPath = (s) => (s.photo ?? '').split('?')[0];

/** 같은 화자인지. 기타 화자와 멤버는 다르고, 둘 다 아이디가 있으면 아이디로, 아니면 이모지·이름(기타 화자는 사진도)으로 본다 @param {Speaker} a @param {Speaker} b */
export const sameSpeaker = (a, b) =>
  !!a.other === !!b.other &&
  (a.id && b.id ? a.id === b.id : a.emoji === b.emoji && a.name === b.name && (!a.other || photoPath(a) === photoPath(b)));

/** 목록에서 speaker와 같은 화자의 자리. 없으면 -1 @param {Speaker[]} cast @param {Speaker | null | undefined} speaker */
export const castIndex = (cast, speaker) => (speaker ? cast.findIndex((s) => sameSpeaker(s, speaker)) : -1);

/** 없으면 끝에 더한 목록 (있으면 그대로) @param {Speaker[]} cast @param {Speaker} speaker */
export const addToCast = (cast, speaker) => (castIndex(cast, speaker) < 0 ? [...cast, speaker] : cast);

/** speaker를 뺀 목록 @param {Speaker[]} cast @param {Speaker} speaker */
export const removeFromCast = (cast, speaker) => cast.filter((s) => !sameSpeaker(s, speaker));

/**
 * before의 자리에 after를 둔 목록. after가 이미 다른 자리에 있으면 그 자리는 뺀다(겹치지 않게).
 * before가 없으면 끝에 더한다
 * @param {Speaker[]} cast @param {Speaker} before @param {Speaker} after
 */
export function replaceInCast(cast, before, after) {
  const old = castIndex(cast, before);
  if (old < 0) return addToCast(cast, after);
  const list = cast.filter((s, i) => i === old || !sameSpeaker(s, after));
  list[list.indexOf(cast[old])] = after;
  return list;
}

/**
 * 목록에서 speaker의 다음(step 1)·이전(-1) 화자. 끝에서 반대쪽 끝으로 돈다.
 * speaker가 없거나 목록에 없으면 첫 화자, 목록이 비었으면 null
 * @param {Speaker[]} cast @param {Speaker | null | undefined} speaker @param {number} step
 */
export function neighborInCast(cast, speaker, step) {
  if (!cast.length) return null;
  const i = castIndex(cast, speaker);
  if (i < 0) return cast[0];
  return cast[(i + step + cast.length) % cast.length];
}

const segmenter = new Intl.Segmenter();
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;

/**
 * 이름 맨 앞의 이모지 하나를 떼어 낸다 (`🍕 피자집` → 🍕 + 피자집)
 * @param {string} value @returns {{ emoji: string, name: string }}
 */
export function splitName(value) {
  const text = value.trim();
  const first = segmenter.segment(text)[Symbol.iterator]().next().value?.segment ?? '';
  if (!EMOJI_RE.test(first) || /^[©®™]$/.test(first)) return { emoji: '', name: text };
  return { emoji: first, name: text.slice(first.length).trim() };
}

/** 이름이 똑같은 프리셋·리스너의 이모지. 없으면 '' @param {{ name: string, emoji: string }[]} list @param {string} name */
export const emojiOfName = (list, name) => list.find((x) => x.name === name)?.emoji ?? '';
