import { client, PAGE } from '../../client.js';
import { log } from '../../platform/log.js';
import { loadMembers, filterGraduated, INCLUDE_GRADUATED_OPTION, buildIndex, search, groupItems, memberCandidate, memberGroups } from '../members/api.js';

/** 이름 뒤에 쓸 수 있는 플래그 (command/command-line.js) @type {import('arca-command-client').CommandDef['flags']} */
const FLAGS = [{ key: 'g', description: '졸업 멤버도 검색' }];

/**
 * 이모지 입력 (/e). 본문·댓글창에서 `/e 키워드`를 치는 동안 커서 아래에 멤버 이모지 후보가 뜨고, Enter로 명령어 텍스트를 이모지로 바꾼다.
 * 키워드 없이 `/e` + Enter는 검색창과 그리드 피커(기수·유닛 그룹)를 연다. 키 처리·목록은 명령어 엔진이 한다.
 * `-g`: 졸업 멤버 포함 설정이 꺼져 있어도 이번만 졸업 멤버까지 찾는다 (`/e -g 코코`, `/e -g` + Enter 그리드 피커)
 * @type {import('../index.js').Feature}
 */
export default {
  id: 'emoji-command',
  name: '이모지 입력 (/e)',
  // 글쓰기·글 수정의 본문, 글 보기의 댓글창 (바로 실행하는 입력 필드는 아카커맨드가 정한다)
  pages: [PAGE.WRITE, PAGE.EDIT, PAGE.ARTICLE],
  description: '본문·댓글창에 /e 를 쳐서 멤버 이모지를 검색해 넣는다. /e 만 치고 Enter를 누르면 격자 피커가 열린다.',
  places: ['body', 'comment'],
  defaultEnabled: true,
  requires: ['members'],
  options: [
    {
      key: 'trailingSpace',
      label: '이모지 뒤에 공백 붙이기',
      description: '넣은 이모지 뒤에 공백을 하나 붙여 바로 이어 쓸 수 있게 한다',
      type: 'toggle',
      default: false,
    },
    INCLUDE_GRADUATED_OPTION,
  ],
  run({ signal, options }) {
    /** 이모지가 있는 멤버 (졸업 멤버는 설정대로) @type {import('../members/api.js').IndexedItem[]} */
    let index = [];
    /** 졸업 멤버까지 넣은 것 (`-g`) @type {import('../members/api.js').IndexedItem[]} */
    let allIndex = [];
    /** 플래그에 맞는 검색 대상 @param {Record<string, true | string>} flags */
    const getIndex = (flags) => (flags.g ? allIndex : index);

    const command = client.registerCommand(
      {
        name: 'e',
        places: ['body', 'comment'],
        description: '멤버 이모지 넣기',
        glyph: '😀',
        flags: FLAGS,
        usage: 'Enter 격자 피커',
        args: { label: '검색어', type: '이름 | 별명' },
        optionalArgs: true,
        list: { title: '이모지 선택', placeholder: '이름·별명·초성·두문자로 검색', empty: '일치하는 이모지가 없습니다', verb: '입력' },
        // 그리드에서 검색어가 없으면 기수·유닛 그룹, 그 밖에는 점수순
        suggest({ args, flags, view }) {
          const items = getIndex(flags);
          if (view === 'grid' && !args.trim()) return memberGroups(groupItems(items));
          return search(items, args).map((r) => memberCandidate(r));
        },
        enter: 'grid',
        pick(choice) {
          const { emoji } = /** @type {import('../members/api.js').Member} */ (choice.value);
          log(`이모지 입력: ${emoji}`);
          return { write: options.trailingSpace ? `${emoji} ` : emoji };
        },
      },
      signal,
    );

    // 네트워크를 기다리지 않는다. 목록이 들어오는 대로 검색에 반영한다
    loadMembers((members) => {
      if (signal.aborted) return; // 받는 사이에 정리됐다 (HMR)
      const withEmoji = members.filter((m) => m.emoji);
      allIndex = buildIndex(withEmoji);
      index = options.includeGraduated ? allIndex : buildIndex(filterGraduated(withEmoji, false));
      command.refresh();
    }, signal);
  },
};
