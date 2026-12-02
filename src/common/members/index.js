import { refreshMembers } from './data.js';

/**
 * 멤버 정보 (공통 설정 섹션). 멤버 목록 받기·검색·프로필 사진·멤버 피커·계정 링크 명령어는 api.js로 명령어에 준다.
 * 이 파일은 client.js가 createClient의 `common`으로 넘기므로 client.js를 import하지 않는다(data.js도 마찬가지).
 * 멤버 목록은 쓰는 명령어가 loadMembers를 호출할 때 받는다.
 * @type {import('arca-command-client').CommonSection}
 */
export default {
  id: 'members',
  title: '멤버 정보',
  description: '/e·/tw·/yt·/d 명령어가 함께 쓰는 멤버 목록. 스프레드시트의 members 시트에서 받아 저장해 둔다.',
  actions: [
    {
      key: 'refresh',
      label: '멤버 목록 새로 받기',
      description: '저장해 둔 멤버 목록을 버리고 스프레드시트에서 새로 받는다. 멤버를 쓰는 명령어는 새로 고침 없이 새 목록을 쓴다',
      busyText: '멤버 목록을 받는 중…',
      // 저장해 둔 목록(api:cache:members)과 서버 캐시를 건너뛰고 받는다. 다른 탭에도 저장소 변경으로 반영된다
      async run() {
        const members = await refreshMembers();
        return `멤버 목록을 새로 받았습니다 (${members.length}명)`;
      },
    },
  ],
};
