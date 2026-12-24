import { error } from '../../platform/log.js';
import { httpGet } from '../../platform/http.js';
import { createLocalCache } from '../../platform/local-cache.js';

/**
 * 멤버 프로필 사진 (members/index.js의 Member.photo: 유튜브·트위터 이미지 주소) 받기·캐시.
 * 화면에 그리는 것은 members/photo-glyph.js의 photoGlyph가 맡고, 대화문 에디터는 받은 JPEG를 그대로 올린다.
 *
 * arca.live의 CSP(img-src 'self')가 외부 이미지·data:·blob: 주소를 모두 막으므로 <img>로 보이지 않는다.
 * 그래서 GM_xmlhttpRequest(platform/http.js)로 받아 Blob으로 넘긴다.
 *
 * 받은 이미지는 PHOTO_SIZE 정사각형 JPEG(5~7KB)로 줄여 arca.live의 localStorage에 남긴다. 그리드 피커는 멤버 수십 명을 한 번에 그리므로
 * 페이지마다 다시 받지 않기 위해서다(GM 저장소에 두지 않는 까닭은 platform/local-cache.js에 있다). 사진이 바뀌면 서버가 주는 주소도 바뀌므로
 * 주소를 키로 쓴다.
 * 이 이미지는 원본 프로필 사진이다. 아카라이브에 올린 이미지 주소는 조회 키가 만료되므로 여기 저장하지 않는다.
 */

/** 저장·업로드하는 이미지 크기(px). 글에는 40px로 보이므로 고해상도 화면을 생각해 두 배보다 조금 크게 둔다 */
const PHOTO_SIZE = 96;
const REQUEST_TIMEOUT_MS = 15000;
/** 저장해 둘 사진 수. 넘으면 오래 쓰지 않은 것부터 지운다 (사진이 바뀌어 남은 옛 주소 정리) */
const STORAGE_LIMIT = 200;

/** 키: 사진 주소(base64 JPEG), USED_KEY(쓴 순서) */
const local = createLocalCache('photo');
/** 사진 주소는 https://로 시작하므로 겹치지 않는다 */
const USED_KEY = 'used';

/** 주소 → 정사각형 JPEG. 받지 못하면 null @type {Map<string, Promise<Blob | null>>} */
const cache = new Map();

/**
 * 사진을 PHOTO_SIZE 정사각형 JPEG로 돌려준다. 저장해 둔 것이 있으면 그것을, 없으면 받아서 줄인다.
 * 같은 주소는 한 번만 받는다. 받지 못하면 null (다음에 다시 받는다)
 * @param {string} url
 * @returns {Promise<Blob | null>}
 */
export function loadPhoto(url) {
  let request = cache.get(url);
  if (!request) {
    const saved = readSaved(url);
    request = saved
      ? Promise.resolve(saved)
      : fetchBlob(url)
          .then(squareJpeg)
          .then(async (blob) => {
            await save(url, blob);
            return blob;
          })
          .catch((e) => {
            cache.delete(url);
            error(`프로필 사진을 받지 못했다: ${url}`, e);
            return null;
          });
    cache.set(url, request);
  }
  return request;
}

/** @param {string} url @returns {Promise<Blob>} */
async function fetchBlob(url) {
  const res = await httpGet(url, { responseType: 'blob', timeout: REQUEST_TIMEOUT_MS });
  if (res.status !== 200 || !res.response) throw new Error(`HTTP ${res.status}`);
  return res.response;
}

/**
 * 정사각형으로 잘라 PHOTO_SIZE로 줄인다. 투명한 부분은 흰색이 된다 (JPEG는 투명을 검게 남긴다)
 * @param {Blob | ImageBitmap} source 넘겨받은 ImageBitmap은 닫지 않는다
 * @param {{ x: number, y: number, side: number }} [crop] 자를 영역(원본 픽셀). 없으면 가운데
 * @returns {Promise<Blob>}
 */
export async function squareJpeg(source, crop) {
  const own = source instanceof Blob;
  const bitmap = own ? await createImageBitmap(source) : source;
  const side = crop?.side ?? Math.min(bitmap.width, bitmap.height);
  const x = crop?.x ?? (bitmap.width - side) / 2;
  const y = crop?.y ?? (bitmap.height - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PHOTO_SIZE;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bitmap, x, y, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  if (own) bitmap.close();
  const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
  if (!out) throw new Error('그림을 만들지 못했다');
  return out;
}

/** 저장해 둔 사진. 없거나 저장소를 못 쓰면 null @param {string} url @returns {Blob | null} */
function readSaved(url) {
  const b64 = local.get(url);
  if (!b64) return null;
  touch(url);
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
  } catch {
    return null;
  }
}

/** 사진을 저장한다. 용량 초과 등으로 실패하면 저장하지 않고 넘어간다 @param {string} url @param {Blob} blob */
async function save(url, blob) {
  let b64;
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    b64 = btoa(bin);
  } catch {
    return; // 저장하지 못해도 그리는 데는 지장 없다
  }
  if (local.set(url, b64)) touch(url);
}

/** 쓴 순서 (오래 쓰지 않은 것이 앞) @returns {string[]} */
function readUsed() {
  try {
    const used = JSON.parse(local.get(USED_KEY) || '[]');
    return Array.isArray(used) ? used.filter((u) => typeof u === 'string') : [];
  } catch {
    return [];
  }
}

/** 쓴 순서를 남기고, 저장한 사진이 STORAGE_LIMIT를 넘으면 오래 쓰지 않은 것부터 지운다 @param {string} url */
function touch(url) {
  const used = readUsed().filter((u) => u !== url);
  used.push(url);
  while (used.length > STORAGE_LIMIT) local.remove(/** @type {string} */ (used.shift()));
  local.set(USED_KEY, JSON.stringify(used));
}
