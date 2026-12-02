import { GM_openInTab } from '$';
import { PAGE } from '../../client.js';
import { twitterUrl, INCLUDE_GRADUATED_OPTION, setupMemberLinkCommand } from '../members/api.js';

/**
 * `/tw 이름·기수·별명` (`/x`·`/트위터`도 같다)
 * - 명령어 팔레트: 후보를 골라 그 멤버의 트위터(X)를 새 탭으로 연다
 * - 글쓰기 본문·댓글창: 커서 아래 후보에서 Enter로 링크를 넣고, Ctrl+Enter로 트위터를 배경 탭으로 연다. `/tw` + Enter는 그리드 피커
 * 계정이 여럿(서브 계정)인 멤버는 고른 뒤 어느 계정인지 한 번 더 고른다
 * `-g`: 졸업 멤버 포함 설정이 꺼져 있어도 이번만 졸업 멤버까지 찾는다 (`/tw -g 코코`)
 * @type {import('../index.js').Feature}
 */
export default {
  id: 'twitter-command',
  name: '트위터 링크 (/tw, /x, /트위터)',
  // 명령어 팔레트는 모든 페이지, 본문·댓글창은 그 입력 필드가 있는 페이지에서만 동작한다
  description: '멤버의 트위터(X) 계정을 명령어 입력창에서 열거나, 본문·댓글창에 링크로 넣는다.',
  pages: Object.values(PAGE),
  places: ['body', 'comment', 'palette'],
  defaultEnabled: true,
  requires: ['members'],
  options: [
    {
      key: 'domain',
      label: '링크 주소',
      description: '열거나 글에 넣는 주소의 도메인',
      type: 'select',
      default: 'x.com',
      choices: [
        { value: 'x.com', label: 'x.com' },
        { value: 'twitter.com', label: 'twitter.com' },
      ],
    },
    {
      key: 'openInBackground',
      label: '명령어 입력창에서 배경 탭으로 열기',
      description: '끄면 연 탭으로 바로 옮겨 간다. 본문·댓글창의 Ctrl+Enter는 늘 배경 탭이다',
      type: 'toggle',
      default: false,
    },
    INCLUDE_GRADUATED_OPTION,
  ],
  run({ signal, options }) {
    setupMemberLinkCommand(
      {
        name: 'tw',
        aliases: ['x', '트위터'],
        field: 'twitter',
        service: '트위터',
        description: '멤버의 트위터(X)를 연다 (/x, /트위터)',
        fieldDescription: '멤버 트위터 링크 넣기',
        fieldGlyph: '🐦',
        fallbackGlyph: '𝕏',
        accountLabels: ['본계정', '서브 계정'],
        url: (handle) => twitterUrl(handle, options.domain),
        display: (handle) => `@${handle}`,
      },
      {
        openTab: (url, background) => GM_openInTab(url, { active: !(background || options.openInBackground), insert: true, setParent: true }),
        includeGraduated: options.includeGraduated,
        signal,
      },
    );
  },
};
