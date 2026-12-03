/**
 * 리소스 `members`: 멤버 목록. 이모지 명령어(/e)·트위터 명령어(/tw)·유튜브 명령어(/yt) 등 멤버를 다루는 명령어가 함께 쓴다.
 *
 * 시트 형식 ('members' 시트, 1행은 헤더):
 *   열은 헤더 이름으로 찾으므로 순서를 바꾸거나 열을 더해도 된다. 아래 이름의 열만 읽는다.
 *   한국어 이름 | 영어 이름 | 유닛 | 별명 | 이모지 | 트위터 | 유튜브 | 졸업 | 아이디 | 사진 | 리스너 | 리스너 이모지
 *   - 유닛·별명·트위터·유튜브·리스너는 쉼표·줄바꿈으로 여러 개 적는다 (유닛 예: 3기, 홀로판타지, JP)
 *   - 트위터는 계정 이름(usadapekora)을 적는다. @usadapekora나 https://x.com/usadapekora도 받는다. 맨 앞이 대표 계정이다
 *   - 유튜브는 핸들(@usadapekora)이나 채널 ID(UC…)를 적는다. https://www.youtube.com/@usadapekora·/channel/UC… 주소도 받는다. 맨 앞이 대표 채널이다
 *   - 졸업은 체크박스(TRUE)나 O·Y·1·졸업 등으로 표시한다. 비어 있거나 FALSE면 활동 중이다
 *   - 아이디는 멤버를 가리키는 바뀌지 않는 값이다(영문 소문자·숫자·'-', 예: usada-pekora). 이름을 바꿔도 예전에 쓴 대화문 등에서 멤버를 찾을 수 있게 한다.
 *     빈 칸은 읽을 때 서버가 영어 이름(없으면 'member')으로 만들어 시트에 적고, 그 뒤로는 그 값을 그대로 쓴다. 열이 없으면 오른쪽 끝에 만든다.
 *     이미 적힌 아이디는 고치지 않는다. 형식이 틀리거나 앞줄과 겹치면 로그를 남기고 응답에서 id를 ''로 보낸다.
 *   - 사진은 프로필 사진 주소다(대화문 명령어가 쓴다). 빈 칸은 읽을 때 서버가 대표 유튜브 채널의 사진(없으면 대표 트위터 계정의 사진)을
 *     찾아 적는다. 찾지 못한 줄은 6시간 동안 다시 찾지 않는다. 열이 없으면 오른쪽 끝에 만든다.
 *     사진을 바꾼 멤버는 칸을 비우거나, 에디터에서 refreshMemberPhotos()를 실행해 모두 다시 찾는다.
 *     유튜브(yt3.googleusercontent.com·yt3.ggpht.com)·트위터(pbs.twimg.com) 이미지 주소만 받는다. 다른 주소는 응답에서 ''로 보낸다
 *   - 리스너는 그 멤버의 팬덤 이름이다(예: 노우사기동맹). 여러 개면 맨 앞이 대표 이름이다
 *   - 리스너 이모지는 리스너를 나타낼 이모지다. 비우면 멤버 이모지를 쓴다(쓰는 쪽이 정한다).
 *     리스너를 함께 쓰는 멤버(예: 후와와·모코코의 러피언즈)처럼 멤버 이모지와 달라야 할 때만 적는다
 *   - 한국어 이름·영어 이름이 모두 빈 줄은 건너뛴다
 * data: [{ id, photo, ko, en, units: string[], aliases: string[], emoji, twitter: string[], youtube: string[], graduated: boolean, fans: string[], fansEmoji }]
 */

const MEMBERS_SHEET_NAME = 'members';
/** 'members'로 바꾸기 전의 시트 이름. setupMembersSheet()가 이 시트를 'members'로 바꾼다 */
const MEMBERS_LEGACY_SHEET_NAME = 'emoji';

/** 헤더 이름 → 응답 필드 */
const MEMBERS_COLUMNS = {
  '한국어 이름': 'ko',
  '영어 이름': 'en',
  유닛: 'units',
  별명: 'aliases',
  이모지: 'emoji',
  트위터: 'twitter',
  유튜브: 'youtube',
  졸업: 'graduated',
  아이디: 'id',
  사진: 'photo',
  리스너: 'fans',
  '리스너 이모지': 'fansEmoji',
};

/** 아이디 형식: 영문 소문자·숫자를 '-'로 이은 것 */
const MEMBERS_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 졸업 칸에서 '졸업했다'로 읽는 값 (대소문자 무시) */
const MEMBERS_TRUE_VALUES = ['true', 'o', 'y', 'yes', '1', 'v', '✓', '✔', '졸업'];

/**
 * 'members' 시트를 준비한다. 에디터에서 한 번 직접 실행한다.
 * - 옛 'emoji' 시트가 있으면 이름을 'members'로 바꾼다 (내용은 그대로)
 * - 둘 다 없으면 헤더와 함께 새로 만든다
 * - 헤더에 없는 열(예: 트위터·유튜브·졸업)은 오른쪽 끝에 더한다. 새로 더한 졸업 열은 체크박스로 만든다
 * - 열을 MEMBERS_COLUMNS 순서로 옮긴다 (이 목록에 없는 열은 그 오른쪽에 남는다)
 * 여러 번 실행해도 된다.
 */
function setupMembersSheet() {
  const ss = apiSpreadsheet_();
  let sheet = ss.getSheetByName(MEMBERS_SHEET_NAME);
  if (!sheet) {
    const legacy = ss.getSheetByName(MEMBERS_LEGACY_SHEET_NAME);
    if (legacy) sheet = legacy.setName(MEMBERS_SHEET_NAME);
  }
  const names = Object.keys(MEMBERS_COLUMNS);
  if (!sheet) {
    sheet = apiEnsureSheet_(MEMBERS_SHEET_NAME, names);
    membersGraduatedCheckbox_(sheet, names.indexOf('졸업'));
    return sheet.getName();
  }

  const readHeader = () =>
    sheet.getLastColumn() ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map((h) => h.trim()) : [];
  const header = readHeader();
  const missing = names.filter((name) => !header.includes(name));
  if (missing.length) {
    sheet.getRange(1, header.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
  }

  // 왼쪽부터 한 열씩 제자리로 옮긴다. 앞 열은 이미 맞춰져 있으므로 옮길 열은 항상 목표 자리의 오른쪽에 있다
  names.forEach((name, i) => {
    const from = readHeader().indexOf(name);
    if (from > i) sheet.moveColumns(sheet.getRange(1, from + 1, sheet.getMaxRows(), 1), i + 1);
  });
  if (missing.includes('졸업')) membersGraduatedCheckbox_(sheet, names.indexOf('졸업'));
  if (!sheet.getFrozenRows()) sheet.setFrozenRows(1);
  return sheet.getName();
}

/** 졸업 열(0부터 센 열 번호)의 2행부터 끝까지를 체크박스로 만든다. 이미 값이 있는 열에는 호출하지 않는다 */
function membersGraduatedCheckbox_(sheet, index) {
  if (index < 0 || sheet.getMaxRows() < 2) return;
  sheet.getRange(2, index + 1, sheet.getMaxRows() - 1, 1).insertCheckboxes();
}

function readMemberRows_() {
  const sheet = apiSpreadsheet_().getSheetByName(MEMBERS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2 || !sheet.getLastColumn()) return [];

  // 표시값으로 읽어 이모지·숫자 이름이 시트에 보이는 그대로 나가게 한다
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
  const header = values[0].map((h) => h.trim());
  /** 필드 → 열 번호 */
  const col = {};
  for (const name of Object.keys(MEMBERS_COLUMNS)) col[MEMBERS_COLUMNS[name]] = header.indexOf(name);
  const cell = (row, field) => (col[field] >= 0 ? String(row[col[field]] || '').trim() : '');
  const ids = membersFillIds_(sheet, values, col, cell);
  const photos = membersFillPhotos_(sheet, values, col, cell, false);

  const members = [];
  values.slice(1).forEach((row, i) => {
    const ko = cell(row, 'ko');
    const en = cell(row, 'en');
    if (!ko && !en) return;
    members.push({
      id: ids[i],
      photo: photos[i],
      ko,
      en,
      units: splitMembersList_(cell(row, 'units')),
      aliases: splitMembersList_(cell(row, 'aliases')),
      emoji: cell(row, 'emoji'),
      twitter: splitMembersList_(cell(row, 'twitter')).map(membersTwitterHandle_).filter(Boolean),
      youtube: splitMembersList_(cell(row, 'youtube')).map(membersYoutubeChannel_).filter(Boolean),
      graduated: MEMBERS_TRUE_VALUES.includes(cell(row, 'graduated').toLowerCase()),
      fans: splitMembersList_(cell(row, 'fans')),
      fansEmoji: cell(row, 'fansEmoji'),
    });
  });
  return members;
}

/**
 * 줄마다 응답에 보낼 아이디를 정한다(values의 2행부터 차례로). 빈 아이디는 새로 만들어 시트에 적는다.
 * 아이디 열이 없으면 오른쪽 끝에 만든다. 이미 적힌 값은 고치지 않는다(형식이 틀리거나 겹치면 '').
 * @returns {string[]}
 */
function membersFillIds_(sheet, values, col, cell) {
  const rows = values.slice(1);
  const isMember = (row) => Boolean(cell(row, 'ko') || cell(row, 'en'));
  const taken = new Set();
  const ids = rows.map((row, i) => {
    const id = cell(row, 'id');
    if (!id || !isMember(row)) return '';
    if (!MEMBERS_ID_RE.test(id)) {
      console.warn(`members ${i + 2}행: 아이디 형식이 틀렸다: ${id}`);
      return '';
    }
    if (taken.has(id)) {
      console.warn(`members ${i + 2}행: 아이디가 앞줄과 겹친다: ${id}`);
      return '';
    }
    taken.add(id);
    return id;
  });

  const blank = rows.map((row, i) => i).filter((i) => isMember(rows[i]) && !cell(rows[i], 'id'));
  if (!blank.length) return ids;

  // 두 요청이 동시에 채우면 같은 아이디를 다른 줄에 적을 수 있어 잠근다. 못 잠그면 이번에는 채우지 않는다
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return ids;
  try {
    let index = col.id;
    if (index < 0) {
      index = sheet.getLastColumn();
      sheet.getRange(1, index + 1).setValue('아이디').setFontWeight('bold');
    }
    const column = sheet.getRange(2, index + 1, rows.length, 1);
    // 잠그기 전에 다른 요청이 채웠을 수 있으므로 열을 다시 읽는다
    const current = column.getDisplayValues().map((r) => String(r[0] || '').trim());
    current.forEach((id) => id && taken.add(id));
    for (const i of blank) {
      if (current[i]) continue;
      const id = membersNewId_(cell(rows[i], 'en'), taken);
      taken.add(id);
      current[i] = id;
      ids[i] = id;
    }
    column.setValues(current.map((id) => [id]));
  } finally {
    lock.releaseLock();
  }
  return ids;
}

/** 영어 이름으로 아이디를 만든다(Usada Pekora → usada-pekora). 겹치면 -2, -3…을 붙인다 */
function membersNewId_(en, taken) {
  const base =
    String(en || '')
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'member';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** 사진을 찾지 못한 줄을 다시 찾지 않는 시간(초) */
const MEMBERS_PHOTO_RETRY_SECONDS = 6 * 60 * 60;
/** 받는 사진 크기(px). 대화문에는 이보다 작게 그린다 */
const MEMBERS_PHOTO_SIZE = 176;

/**
 * 에디터에서 직접 실행한다: 모든 멤버의 사진을 다시 찾아 적는다(멤버가 사진을 바꿨을 때).
 * 찾지 못한 줄은 원래 값을 그대로 둔다.
 */
function refreshMemberPhotos() {
  const sheet = apiSpreadsheet_().getSheetByName(MEMBERS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return 0;
  const values = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
  const header = values[0].map((h) => h.trim());
  const col = {};
  for (const name of Object.keys(MEMBERS_COLUMNS)) col[MEMBERS_COLUMNS[name]] = header.indexOf(name);
  const cell = (row, field) => (col[field] >= 0 ? String(row[col[field]] || '').trim() : '');
  membersFillPhotos_(sheet, values, col, cell, true);
  CacheService.getScriptCache().remove(apiCacheKey_('members'));
  return sheet.getLastRow() - 1;
}

/**
 * 줄마다 응답에 보낼 사진 주소를 정한다(values의 2행부터 차례로). 빈 칸은 찾아서 시트에 적는다(all이면 모든 줄을 다시 찾는다).
 * 사진 열이 없으면 오른쪽 끝에 만든다.
 * @returns {string[]}
 */
function membersFillPhotos_(sheet, values, col, cell, all) {
  const rows = values.slice(1);
  const isMember = (row) => Boolean(cell(row, 'ko') || cell(row, 'en'));
  const photos = rows.map((row) => membersPhotoUrl_(cell(row, 'photo')));
  const cache = CacheService.getScriptCache();
  // 찾지 못한 줄은 한동안 다시 찾지 않는다 (요청마다 유튜브·트위터를 호출하지 않게). 표시는 줄의 계정으로 둔다
  const missKey = (row) => `members:photo-miss3:${cell(row, 'youtube')}|${cell(row, 'twitter')}`.slice(0, 250);
  const todo = rows
    .map((row, i) => i)
    .filter((i) => isMember(rows[i]) && (all || !cell(rows[i], 'photo')))
    .filter((i) => cell(rows[i], 'youtube') || cell(rows[i], 'twitter'));
  const missed = all || !todo.length ? {} : cache.getAll(todo.map((i) => missKey(rows[i])));
  const pending = todo.filter((i) => !missed[missKey(rows[i])]);
  if (!pending.length) return photos;

  // 두 요청이 동시에 같은 칸을 찾지 않게 잠근다. 못 잠그면 이번에는 채우지 않는다
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return photos;
  try {
    let index = col.photo;
    if (index < 0) {
      index = sheet.getLastColumn();
      sheet.getRange(1, index + 1).setValue('사진').setFontWeight('bold');
    }
    const column = sheet.getRange(2, index + 1, rows.length, 1);
    // 잠그기 전에 다른 요청이 채웠을 수 있으므로 열을 다시 읽는다
    const current = column.getDisplayValues().map((r) => String(r[0] || '').trim());
    const targets = pending.filter((i) => all || !current[i]);
    const found = membersFindPhotos_(
      targets.map((i) => ({
        youtube: membersYoutubeChannel_(splitMembersList_(cell(rows[i], 'youtube'))[0] || ''),
        twitter: membersTwitterHandle_(splitMembersList_(cell(rows[i], 'twitter'))[0] || ''),
      })),
    );
    const misses = {};
    targets.forEach((i, k) => {
      const photo = found[k];
      if (photo) {
        current[i] = photo;
        photos[i] = photo;
      } else if (photo === '') {
        // 계정에 사진이 없다고 답했다. 한동안 다시 찾지 않는다
        misses[missKey(rows[i])] = '1';
        console.warn(`members ${i + 2}행: 사진을 찾지 못했다`);
      } else {
        // 요청이 거절되거나 실패했다(429·5xx 등). 다음 요청에서 다시 찾는다
        console.warn(`members ${i + 2}행: 사진을 받지 못했다. 다음에 다시 찾는다`);
      }
    });
    column.setValues(current.map((v) => [v]));
    if (Object.keys(misses).length) cache.putAll(misses, MEMBERS_PHOTO_RETRY_SECONDS);
  } finally {
    lock.releaseLock();
  }
  return photos;
}

/** 한 번에 보내는 요청 수. 많이 보내면 유튜브·fxtwitter가 일부를 거절한다 */
const MEMBERS_PHOTO_BATCH = 8;

/**
 * 계정마다 프로필 사진 주소를 찾는다. 유튜브 채널 페이지의 og:image를 먼저 보고, 없으면 트위터(api.fxtwitter.com)를 본다.
 * @param {{ youtube: string, twitter: string }[]} accounts
 * @returns {(string | null)[]} 찾은 주소. 계정에 사진이 없으면 '', 요청이 실패해 알 수 없으면 null
 */
function membersFindPhotos_(accounts) {
  /** 주소마다 { code, text }. 빈 주소는 null, 요청 자체가 실패하면 code 0 */
  const fetchAll = (urls) => {
    const out = urls.map(() => null);
    const sent = urls.map((url, i) => i).filter((i) => urls[i]);
    for (let at = 0; at < sent.length; at += MEMBERS_PHOTO_BATCH) {
      const part = sent.slice(at, at + MEMBERS_PHOTO_BATCH);
      let responses = [];
      try {
        responses = UrlFetchApp.fetchAll(
          part.map((i) => ({
            url: urls[i],
            muteHttpExceptions: true,
            followRedirects: true,
            // 유럽 등에서 동의 화면으로 보내지 않게 한다
            headers: { 'Accept-Language': 'en', Cookie: 'SOCS=CAI' },
          })),
        );
      } catch (err) {
        console.warn(`사진 찾기 요청 실패: ${err}`);
      }
      part.forEach((i, k) => {
        const res = responses[k];
        out[i] = res ? { code: res.getResponseCode(), text: res.getContentText() } : { code: 0, text: '' };
      });
    }
    return out;
  };
  /** 없다는 답(404·410)인지 */
  const gone = (res) => res.code === 404 || res.code === 410;

  const youtubePage = (channel) =>
    !channel ? '' : channel.startsWith('@') ? `https://www.youtube.com/${encodeURI(channel)}` : `https://www.youtube.com/channel/${channel}`;
  /** @type {(string | null)[]} */
  const photos = fetchAll(accounts.map((a) => youtubePage(a.youtube))).map((res) => {
    if (!res) return '';
    const m = res.code === 200 && res.text.match(/<meta property="og:image" content="([^"]+)"/);
    if (m) return membersPhotoUrl_(m[1].replace(/&amp;/g, '&'));
    // 200인데 og:image가 없으면 봇 확인 화면 등일 수 있어 알 수 없는 것으로 본다
    return gone(res) ? '' : null;
  });

  const left = accounts.map((a, i) => (!photos[i] && a.twitter ? `https://api.fxtwitter.com/${a.twitter}` : ''));
  fetchAll(left).forEach((res, i) => {
    if (!res) return;
    let found = null;
    if (res.code === 200) {
      try {
        const url = JSON.parse(res.text).user.avatar_url;
        // 정지·없는 계정이면 기본 사진을 준다
        found = url && !/default_profile/.test(url) ? membersPhotoUrl_(url) : '';
      } catch (err) {
        found = null;
      }
    } else if (gone(res)) {
      found = '';
    }
    // 찾았으면 쓰고, 유튜브에 없다고 확인한 줄만 트위터 결과(없음·알 수 없음)로 바꾼다
    if (found || photos[i] === '') photos[i] = found;
  });
  return photos;
}

/** 받는 이미지 주소(유튜브·트위터 프로필 사진)만 남기고 크기를 MEMBERS_PHOTO_SIZE로 맞춘다. 아니면 '' */
function membersPhotoUrl_(text) {
  const s = String(text || '').trim();
  const yt = s.match(/^https:\/\/yt3\.(?:googleusercontent\.com|ggpht\.com)\/((?:ytc\/)?[A-Za-z0-9_-]+)(?:=[^?#\s]*)?$/);
  if (yt) return `https://yt3.googleusercontent.com/${yt[1]}=s${MEMBERS_PHOTO_SIZE}-c-k-c0x00ffffff-no-rj`;
  const tw = s.match(/^https:\/\/pbs\.twimg\.com\/profile_images\/(\d+)\/([A-Za-z0-9_-]+?)(?:_(?:normal|bigger|mini|200x200|400x400))?(\.(?:jpe?g|png|webp))?$/i);
  if (tw) return `https://pbs.twimg.com/profile_images/${tw[1]}/${tw[2]}_200x200${tw[3] || ''}`;
  return '';
}

/** 쉼표·줄바꿈으로 나눈 목록 칸을 배열로 바꾼다. */
function splitMembersList_(text) {
  return String(text || '')
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 계정 이름·@계정·x.com(twitter.com) 주소에서 계정 이름만 꺼낸다. 형식이 맞지 않으면 '' */
function membersTwitterHandle_(text) {
  const m = String(text)
    .trim()
    .match(/^(?:(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/)?@?([A-Za-z0-9_]{1,15})\/?(?:[?#].*)?$/);
  return m ? m[1] : '';
}

/**
 * 핸들·채널 ID·youtube.com 주소에서 채널을 꺼낸다. 핸들은 '@핸들', 채널 ID는 'UC…'로 돌려준다. 형식이 맞지 않으면 ''
 * 받는 형식: @pekora, pekora, UCxxxx, https://www.youtube.com/@pekora(/videos 등), https://youtube.com/channel/UCxxxx
 */
function membersYoutubeChannel_(text) {
  let s = String(text).trim();
  const url = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/(.+)$/i);
  if (url) {
    const path = url[1].split(/[?#]/)[0];
    const channel = path.match(/^channel\/(UC[A-Za-z0-9_-]{22})(?:\/|$)/);
    if (channel) return channel[1];
    const handle = path.match(/^(@[^/]+)(?:\/|$)/);
    if (!handle) return '';
    s = handle[1];
  }
  if (/^UC[A-Za-z0-9_-]{22}$/.test(s)) return s;
  try {
    s = decodeURIComponent(s);
  } catch (e) {
    return '';
  }
  const m = s.match(/^@?([^\s/?#@]{3,30})$/);
  return m ? '@' + m[1] : '';
}
