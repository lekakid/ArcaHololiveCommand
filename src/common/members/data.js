/* global __DEBUG_BUILD__ */
import { isApiConfigured, loadResource, refreshResource } from '../../server/gas.js';
import { log, error } from '../../platform/log.js';
import { SAMPLE_MEMBERS } from './sample.js';

/**
 * 멤버 목록 (서버 리소스 `members`, gas/members.js). 이모지·트위터 등 멤버를 다루는 명령어가 함께 쓴다.
 *
 * @typedef {object} Member
 * @property {string} id         바뀌지 않는 아이디 (예: usada-pekora). 이름이 바뀌어도 멤버를 찾을 때 쓴다. 서버가 채우지만 형식이 틀리면 ''
 * @property {string} ko         한국어 이름
 * @property {string} en         영어 이름
 * @property {string[]} aliases  별명
 * @property {string[]} units    소속 유닛·기수·지부 (예: 3기, 홀로판타지, JP). 맨 앞이 대표 그룹
 * @property {string} emoji      이모지 (없으면 '')
 * @property {string[]} twitter  트위터(X) 계정 이름. 맨 앞이 대표 계정
 * @property {string[]} youtube  유튜브 채널. 핸들(`@usadapekora`)이나 채널 ID(`UC…`). 맨 앞이 대표 채널
 * @property {boolean} graduated 졸업한 멤버인지
 * @property {string} photo      프로필 사진 주소 (유튜브·트위터 이미지, 서버가 채운다). 없으면 ''
 */

/**
 * 멤버를 다루는 명령어가 함께 쓰는 세부 설정: 졸업 멤버를 후보에 넣을지. 명령어의 `options`에 넣고 `filterGraduated`로 거른다.
 * @type {import('arca-command-client').OptionDef}
 */
export const INCLUDE_GRADUATED_OPTION = {
  key: 'includeGraduated',
  label: '졸업 멤버 포함',
  description: '시트에서 졸업으로 표시한 멤버도 후보에 넣는다',
  type: 'toggle',
  default: false,
};

/**
 * 졸업 멤버를 뺀다 (include가 참이면 그대로 둔다)
 * @param {Member[]} members
 * @param {boolean} include
 */
export const filterGraduated = (members, include) => (include ? members : members.filter((m) => !m.graduated));

/**
 * 멤버 목록을 불러온다. 저장해 둔 목록이 있으면 먼저 넘기고 새로 받으면 다시 넘긴다 (onMembers가 두 번 호출될 수 있다).
 * 같은 페이지의 여러 명령어가 호출해도 서버 요청은 한 번만 간다 (server/gas.js).
 * 설정 화면에서 멤버 목록을 새로 받으면(`refreshMembers`, 다른 탭 포함) signal이 abort되기 전까지 새 목록으로 다시 호출한다.
 * @param {(members: Member[]) => void} onMembers
 * @param {AbortSignal} signal 명령어를 등록한 signal
 */
export function loadMembers(onMembers, signal) {
  if (!isApiConfigured()) {
    if (__DEBUG_BUILD__) {
      log('API 주소가 비어 있어 예시 데이터를 쓴다');
      onMembers(SAMPLE_MEMBERS);
    } else {
      error('API 주소가 설정되지 않았다');
    }
    return;
  }
  loadResource('members', { parse: sanitize, onData: onMembers, signal });
}

/**
 * 저장해 둔 멤버 목록을 버리고 서버에서 새로 받는다 (설정 화면). 받지 못하면 저장해 둔 목록은 그대로 두고 던진다.
 * @returns {Promise<Member[]>}
 */
export const refreshMembers = () => refreshResource('members', sanitize);

/** 트위터 계정 주소 @param {string} handle */
export const twitterUrl = (handle, domain = 'x.com') => `https://${domain}/${handle}`;

/** 유튜브 채널 주소. 핸들(`@…`)이면 /@핸들, 아니면 채널 ID로 /channel/ID @param {string} channel */
export const youtubeUrl = (channel) =>
  channel.startsWith('@')
    ? `https://www.youtube.com/@${encodeURIComponent(channel.slice(1))}`
    : `https://www.youtube.com/channel/${channel}`;

/** 유튜브 핸들(`@` 포함)·채널 ID 형식 */
const YOUTUBE_RE = /^(?:@[^\s/?#@]{3,30}|UC[A-Za-z0-9_-]{22})$/;

/** 멤버 아이디 형식 (gas/members.js의 MEMBERS_ID_RE와 같다) */
const MEMBER_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 프로필 사진 주소로 받는 곳 (userscript.meta.js의 connect에도 있어야 받을 수 있다) */
const PHOTO_RE = /^https:\/\/(?:yt3\.googleusercontent\.com|pbs\.twimg\.com)\/[^\s"'<>]+$/;

/** 서버 응답에서 형식이 맞는 항목만 남긴다. @returns {Member[]} */
export function sanitize(items) {
  if (!Array.isArray(items)) throw new Error('members 응답이 배열이 아니다');
  const str = (v) => (typeof v === 'string' ? v : '');
  const list = (v) => (Array.isArray(v) ? v.filter((a) => str(a)) : []);
  return items
    .filter((it) => it && (str(it.ko) || str(it.en)))
    .map((it) => ({
      id: MEMBER_ID_RE.test(str(it.id)) ? str(it.id) : '',
      ko: str(it.ko),
      en: str(it.en),
      aliases: list(it.aliases),
      units: list(it.units),
      emoji: str(it.emoji),
      twitter: list(it.twitter).filter((h) => /^[A-Za-z0-9_]{1,15}$/.test(h)),
      youtube: list(it.youtube).filter((c) => YOUTUBE_RE.test(c)),
      graduated: it.graduated === true,
      photo: PHOTO_RE.test(str(it.photo)) ? str(it.photo) : '',
    }));
}
