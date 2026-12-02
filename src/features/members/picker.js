import { Picker } from '../../ui/picker/picker.js';
import { photoGlyph } from './photo-glyph.js';

/**
 * 멤버 피커 옵션. 피커(ui/picker)의 PickerOptions에서 이미지 옵션만 멤버에 맞게 바꾼다.
 * @typedef {Omit<import('../../ui/picker/picker.js').PickerOptions, 'glyph' | 'picture'> & {
 *   glyph?: (member: import('./data.js').Member) => string,
 *   photo?: (member: import('./data.js').Member) => string,
 * }} MemberPickerOptions
 *   glyph: 칸·줄에 그릴 이모지 (기본: 멤버 이모지)
 *   photo: 칸·줄에 그릴 프로필 사진 주소. 주소가 있으면 glyph 대신 사진을 그리고, 받기 전·받지 못하면 glyph의 첫 이모지를 둔다.
 *   없으면 glyph만 그린다 (이모지 명령어는 이모지를 고르는 것이라 쓰지 않는다)
 */

/**
 * 멤버를 고르는 피커 (커서 아래 목록·그리드). 후보는 search.js의 search·groupItems 결과를 넘긴다.
 * @param {MemberPickerOptions} options
 * @param {ConstructorParameters<typeof Picker>[1]} handlers
 */
export function createMemberPicker({ glyph = (m) => m.emoji, photo, ...options }, handlers) {
  return new Picker(
    {
      ...options,
      glyph,
      picture: photo
        ? (m, emoji) => {
            const url = photo(m);
            return url ? photoGlyph(url, emoji) : null;
          }
        : undefined,
    },
    handlers,
  );
}
