import { PAGE } from '../../client.js';
import { loadMembers, filterGraduated, INCLUDE_GRADUATED_OPTION, buildIndex } from '../members/api.js';
import { setupDialogueCommand } from './command.js';

/** @type {import('../index.js').Feature} */
export default {
  id: 'dialogue-command',
  name: '대화문 입력 (/d)',
  // 대화문은 표(HTML)라서 글쓰기·글 수정의 본문에서만 쓴다
  pages: [PAGE.WRITE, PAGE.EDIT],
  description:
    '본문에 /d 를 치고 Enter를 누르면 멤버 이모지와 말풍선으로 된 대화문을 만든다. 넣은 대화문 안에서 /d 를 치면 다시 고친다.',
  places: ['body'],
  defaultEnabled: true,
  requires: ['members'],
  options: [
    INCLUDE_GRADUATED_OPTION,
    {
      key: 'photos',
      label: '프로필 사진',
      description: '멤버 칸에 이모지 대신 멤버의 프로필 사진(유튜브·트위터)을 넣는다. 사진은 글에 그림으로 올리고, 같은 글에 이미 올린 사진은 다시 쓴다. 사진이 없는 멤버는 이모지로 둔다.',
      type: 'toggle',
      default: true,
    },
  ],
  run({ signal, options }) {
    /** @type {import('../members/api.js').IndexedItem[]} */
    let index = [];
    /** @type {import('../members/api.js').Member[]} */
    let all = [];
    const command = setupDialogueCommand(() => index, () => all, signal, { photos: options.photos });
    loadMembers((members) => {
      if (signal.aborted) return; // 받는 사이에 정리됐다 (HMR)
      all = members;
      index = buildIndex(filterGraduated(members, options.includeGraduated).filter((m) => m.emoji));
      command.refresh();
    }, signal);
  },
};
