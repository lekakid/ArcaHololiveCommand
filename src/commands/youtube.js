import { GM_openInTab } from '$';
import { youtubeUrl, INCLUDE_GRADUATED_OPTION, setupMemberLinkCommand } from '../common/members/api.js';

/**
 * `/yt 이름·기수·별명` (`/유튜브`도 같다)
 * - 명령어 팔레트: 후보를 골라 그 멤버의 유튜브 채널을 새 탭으로 연다
 * - 글쓰기 본문·댓글창: 커서 아래 후보에서 Enter로 링크를 넣고, Ctrl+Enter로 채널을 배경 탭으로 연다
 * 채널이 여럿(서브 채널)인 멤버는 고른 뒤 어느 채널인지 한 번 더 고른다
 * `-g`: 졸업 멤버 포함 설정이 꺼져 있어도 이번만 졸업 멤버까지 찾는다 (`/yt -g 아쿠아`)
 * @param {AbortSignal} signal
 */
export default function youtubeCommand(signal) {
  setupMemberLinkCommand(
    {
      name: 'yt',
      title: '유튜브 링크 (/yt, /유튜브)',
      aliases: ['유튜브'],
      field: 'youtube',
      service: '유튜브',
      description: '멤버의 유튜브 채널을 연다 (/유튜브)',
      fieldDescription: '멤버 유튜브 채널 링크 넣기',
      fieldGlyph: '▶️',
      fallbackGlyph: '▶️',
      accountLabels: ['본채널', '서브 채널'],
      url: (channel) => youtubeUrl(channel),
      display: (channel) => channel,
      options: [
        {
          key: 'openInBackground',
          label: '명령어 입력창에서 배경 탭으로 열기',
          description: '끄면 연 탭으로 바로 옮겨 간다. 본문·댓글창의 Ctrl+Enter는 늘 배경 탭이다',
          type: 'toggle',
          default: false,
        },
        INCLUDE_GRADUATED_OPTION,
      ],
    },
    {
      openTab: (url, background, options) => GM_openInTab(url, { active: !(background || options.openInBackground), insert: true, setParent: true }),
      signal,
    },
  );
}
