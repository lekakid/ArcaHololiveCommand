import { twemoji } from '../../ui/twemoji.js';
import { loadPhoto } from './photo.js';

/** 주소 → 풀어 둔 프로필 사진. 이 페이지에서 두 번째부터는 바로 그린다 @type {Map<string, ImageBitmap>} */
const bitmaps = new Map();

/** 이미지를 그린 canvas @param {ImageBitmap} bitmap */
function toCanvas(bitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d').drawImage(bitmap, 0, 0);
  return canvas;
}

/**
 * 멤버 이미지: 동그란 프로필 사진 (photo.js로 받는다). 사진을 받기 전·받지 못한 경우에는 이모지(twemoji)를 둔다.
 * CSP 때문에 <img> 대신 createImageBitmap으로 풀어 canvas에 그린다(canvas는 img-src 검사를 받지 않는다).
 * 이 페이지에서 이미 그린 사진은 바로 그린다. 크기는 글자 크기(1em)를 따른다 (.photo 스타일은 쓰는 쪽 CSS에 둔다:
 * `.photo { display: inline-block; width: 1em; height: 1em }`, `.photo canvas { display: block; width: 100%; height: 100%; border-radius: 50% }`).
 * @param {string} url 사진 주소 ('' 이면 이모지만)
 * @param {string} emoji
 */
export function photoGlyph(url, emoji) {
  if (!url) return twemoji(emoji);
  const span = document.createElement('span');
  span.className = 'photo';
  const ready = bitmaps.get(url);
  if (ready) {
    span.append(toCanvas(ready));
    return span;
  }
  span.append(twemoji(emoji));
  loadPhoto(url).then(async (blob) => {
    if (!blob) return;
    let bitmap = bitmaps.get(url);
    if (!bitmap) {
      bitmap = await createImageBitmap(blob);
      bitmaps.set(url, bitmap);
    }
    span.replaceChildren(toCanvas(bitmap));
  });
  return span;
}
