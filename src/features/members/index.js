import { PAGE } from '../../client.js';
import { refreshMembers } from './data.js';

/**
 * 멤버 정보 (의존 모듈). 멤버 목록 받기·검색·프로필 사진·멤버 피커·계정 링크 명령어를 다른 기능에 준다(api.js).
 * 스스로 켜고 끄지 않고, `requires: ['members']`를 적은 기능이 api.js로 가져다 쓴다.
 * 멤버 목록은 쓰는 기능이 loadMembers를 호출할 때 받으므로 run()이 없다.
 * @type {import('../index.js').Feature}
 */
export default {
  id: 'members',
  name: '멤버 정보',
  description: '이모지·트위터·유튜브·대화문 명령어가 함께 쓰는 멤버 목록. 스프레드시트의 members 시트에서 받아 저장해 둔다.',
  pages: Object.values(PAGE),
  library: true,
  defaultEnabled: true,
  actions: [
    {
      key: 'refresh',
      label: '멤버 목록 새로 받기',
      description: '저장해 둔 멤버 목록을 버리고 스프레드시트에서 새로 받는다. 멤버를 쓰는 기능은 새로 고침 없이 새 목록을 쓴다',
      busyText: '멤버 목록을 받는 중…',
      // 저장해 둔 목록(api:cache:members)과 서버 캐시를 건너뛰고 받는다. 다른 탭에도 저장소 변경으로 반영된다
      async run() {
        const members = await refreshMembers();
        return `멤버 목록을 새로 받았습니다 (${members.length}명)`;
      },
    },
  ],
};
