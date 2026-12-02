/* global __BUILD_VERSION__ */
import { createClient } from 'arca-command-client';
import { debugGate } from './platform/debug-gate.js';

/**
 * 이 스크립트(홀로라이브 커맨드)의 아카커맨드 클라이언트. 기능은 명령어·설정 탭 등록과 아카커맨드가 아는 것(페이지 종류·테마·이미지 업로드·알림)을
 * 모두 이것으로 쓴다. 아카커맨드(명령어 엔진·아카라이브 지식)는 다른 스크립트라 메시지로만 이야기한다.
 */
export const client = createClient(
  { id: 'hololive-command', name: '홀로라이브 커맨드', version: __BUILD_VERSION__ },
  // 디버그 빌드 테스트용: 이 스크립트가 늦게 뜨거나 없는 것을 모킹한다 (platform/debug-gate.js)
  { gate: debugGate('hololive-command') },
);

if (import.meta.hot) import.meta.hot.dispose(() => client.close());
export { PAGE } from 'arca-command-client';
