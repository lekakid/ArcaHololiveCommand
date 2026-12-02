import { log } from '../../platform/log.js';
import { client } from '../../client.js';
import { buildIndex, search, groupItems } from './search.js';
import { loadMembers, filterGraduated } from './data.js';
import { memberCandidate, memberGroups, memberLook } from './candidates.js';
import { loadPhoto } from './photo.js';

/**
 * 멤버의 계정(트위터·유튜브 등) 링크를 열거나 넣는 명령어. 트위터·유튜브 명령어가 함께 쓴다. 키 처리·목록은 명령어 엔진이 한다.
 * - 명령어 팔레트: 후보를 골라 그 계정을 새 탭으로 연다
 * - 글쓰기 본문·댓글창: 커서 아래 후보에서 Enter로 링크를 넣고, Ctrl+Enter로 계정을 배경 탭으로 연다(목록은 그대로).
 *   키워드 없이 `/<명령어>` + Enter를 치면 검색창과 그리드 피커(기수·유닛 그룹)를 연다
 * 계정이 여럿(서브 계정)인 멤버는 고른 뒤 어느 계정인지 한 번 더 고른다 (Candidate.options)
 * 플래그 `-g`: 졸업 멤버도 포함 설정이 꺼져 있어도 이번만 졸업 멤버까지 찾는다 (`/tw -g 코코`, `/tw -g` + Enter 그리드 피커)
 * 세부 설정 값(options)은 콜백이 불릴 때마다 받으므로 설정을 바꿔도 다시 등록하지 않는다. `includeGraduated`(INCLUDE_GRADUATED_OPTION)는 여기서 쓴다
 *
 * @typedef {object} LinkCommandSpec
 * @property {string} name        명령어 이름 (예: 'tw')
 * @property {string} title       설정 화면에 보일 이름. 목록에서는 끝의 괄호를 뗀다 (예: '트위터 링크 (/tw, /x, /트위터)')
 * @property {string[]} aliases   다른 이름 (예: ['x', '트위터'])
 * @property {'twitter' | 'youtube'} field  계정 목록이 든 멤버 필드. 맨 앞이 대표 계정이다
 * @property {string} service     서비스 이름 (예: '트위터'). 안내 문구에 쓴다
 * @property {string} description 명령어 팔레트 설명
 * @property {string} fieldDescription 본문·댓글창 명령어 목록에 보일 짧은 설명
 * @property {string} fieldGlyph  본문·댓글창 명령어 목록에 보일 이모지
 * @property {string} fallbackGlyph 멤버에 이모지가 없을 때 쓰는 이미지
 * @property {[string, string]} accountLabels 대표 계정·서브 계정 구분 (예: ['본계정', '서브 계정'])
 * @property {(account: string, options: Record<string, any>) => string} url  계정 주소 (options: 이 명령어의 세부 설정 값)
 * @property {(account: string) => string} display 후보에 보일 계정 문자열 (예: '@pekora')
 * @property {import('arca-command-client').OptionDef[]} options 설정 화면의 세부 설정
 */

/** 이름 뒤에 쓸 수 있는 플래그 (command/command-line.js) @type {import('arca-command-client').CommandDef['flags']} */
const FLAGS = [{ key: 'g', description: '졸업 멤버도 검색' }];

/**
 * @param {LinkCommandSpec} spec
 * @param {{ openTab: (url: string, background: boolean, options: Record<string, any>) => void, signal: AbortSignal }} opts
 */
export function setupMemberLinkCommand(spec, { openTab, signal }) {
  /** 그 계정이 등록된 졸업하지 않은 멤버 @type {import('./search.js').IndexedItem[]} */
  let index = [];
  /** 졸업 멤버까지 넣은 것 (`-g`, 졸업 멤버 포함 설정) @type {import('./search.js').IndexedItem[]} */
  let allIndex = [];
  /** 플래그·설정에 맞는 검색 대상 @param {Record<string, true | string>} flags @param {Record<string, any>} options */
  const getIndex = (flags, options) => (flags.g || options.includeGraduated ? allIndex : index);
  /** @param {import('./data.js').Member} m */
  const accounts = (m) => m[spec.field];

  /** @type {import('./candidates.js').MemberCandidateOptions} */
  const look = {
    glyph: (m) => m.emoji || spec.fallbackGlyph,
    // 프로필 사진 (없으면 이모지로 그린다)
    photo: (m) => m.photo,
    // 계정 설명. 서브 계정이 있으면 개수를 붙인다 (`@pekora +1`)
    detail: (m) => {
      const list = accounts(m);
      return `${spec.display(list[0])}${list.length > 1 ? ` +${list.length - 1}` : ''}`;
    },
    // 고르면 대표 계정. Ctrl+Enter도 대표 계정을 연다
    value: (m) => accounts(m)[0],
    // 서브 계정이 있으면 고른 뒤 계정 목록이 한 번 더 나온다
    options: (m) => {
      const list = accounts(m);
      if (list.length < 2) return undefined;
      return list.map((acc, i) => ({ label: spec.display(acc), detail: spec.accountLabels[i === 0 ? 0 : 1], ...memberLook(m, look), value: acc }));
    },
  };

  /** 계정 링크. 본문에는 주소를 텍스트로 한 링크를, 댓글창에는 주소를 넣는다 @param {string} account @param {Record<string, any>} options */
  const link = (account, options) => {
    const raw = spec.url(account, options);
    const url = escapeHtml(raw);
    return { html: `<a href="${url}">${url}</a>&nbsp;`, text: `${raw} ` };
  };

  const command = client.registerCommand(
    {
      name: spec.name,
      title: spec.title,
      aliases: spec.aliases,
      places: ['body', 'comment', 'palette'],
      description: spec.fieldDescription,
      paletteDescription: spec.description,
      glyph: spec.fieldGlyph,
      flags: FLAGS,
      usage: 'Enter 격자 피커',
      args: { label: '검색어', type: '이름 | 기수 | 별명' },
      optionalArgs: true,
      list: {
        title: `${spec.service} 계정 선택`,
        placeholder: '이름·별명·초성·두문자로 검색',
        empty: `${spec.service}가 등록된 멤버 중 일치하는 멤버가 없습니다`,
        verb: '넣기',
        ctrlEnter: `${spec.service} 열기`,
      },
      // 그리드에서 검색어가 없으면 기수·유닛 그룹, 그 밖에는 점수순
      suggest({ args, flags, view, options }) {
        const items = getIndex(flags, options);
        if (view === 'grid' && !args.trim()) return memberGroups(groupItems(items), look);
        return search(items, args).map((r) => memberCandidate(r, look));
      },
      enter: 'grid',
      pick(choice, { ctrl, options }) {
        const account = /** @type {string} */ (choice.value);
        if (ctrl) {
          // 계정을 배경 탭으로 열고 후보는 그대로 둔다. 확인한 뒤 Enter로 넣을 수 있다
          openTab(spec.url(account, options), true, options);
          log(`${spec.service} 열기: ${spec.display(account)}`);
          return undefined;
        }
        log(`${spec.service} 링크 입력: ${spec.display(account)}`);
        return { write: link(account, options) };
      },
      run({ choice, options }) {
        if (!choice) return;
        openTab(spec.url(/** @type {string} */ (choice.value), options), false, options);
      },
      // 후보의 picture(사진 주소)로 프로필 사진을 준다
      picture: loadPhoto,
      defaultEnabled: true,
      options: spec.options,
    },
    signal,
  );

  // 네트워크를 기다리지 않는다. 목록이 들어오는 대로 검색에 반영한다
  loadMembers((members) => {
    if (signal.aborted) return; // 받는 사이에 정리됐다 (HMR)
    const withAccount = members.filter((m) => accounts(m).length);
    allIndex = buildIndex(withAccount);
    index = buildIndex(filterGraduated(withAccount, false));
    command.refresh();
  }, signal);
}

/** @param {string} s */
function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
