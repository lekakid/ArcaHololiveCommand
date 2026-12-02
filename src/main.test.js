import { describe, expect, it, vi } from 'vitest';

// 아카커맨드에 보내는 등록 정보(이름·title·쓸 수 있는 곳·순서)는 이 저장소가 정한다.
// 그것을 화면에 그리는 일(팔레트·설정 목록·켜기/끄기)은 아카커맨드가 맡으므로 여기서는 보내는 값만 본다.

/** 무엇을 불러도 아무것도 하지 않는 객체 (registerCommand가 돌려주는 명령어 등) */
const noop = () => new Proxy(() => {}, { get: (_, key) => (key === 'then' ? undefined : noop()) });
const registered = [];

vi.mock('arca-command-client', () => ({ setupClientMenu: () => {}, setupClientNotice: () => {}, PAGE: {} }));
vi.mock('./client.js', () => ({
  PAGE: {},
  client: new Proxy(
    {
      // 이어지지 않은 채로 둔다
      ready: new Promise(() => {}),
      registerCommand: (def) => {
        registered.push(def);
        return noop();
      },
    },
    { get: (target, key) => (key in target ? target[key] : noop()) },
  ),
}));

await import('./main.js');

describe('명령어 등록', () => {
  it('등록 순서 (설정 화면 목록 순서)', () => {
    expect(registered.map((d) => d.name)).toEqual(['e', 'tw', 'yt', 'cc', 'd']);
  });

  it('title은 `이름 (/명령어, /별칭…)`', () => {
    for (const d of registered) {
      const names = [d.name, ...(d.aliases ?? [])].map((n) => `/${n}`).join(', ');
      expect(d.title).toMatch(new RegExp(`^\\S.* \\(${names.replace(/[/]/g, '\\/')}\\)$`));
    }
  });

  it('쓸 수 있는 곳: /e·/d는 팔레트에 없고, /d는 본문에서만', () => {
    const places = Object.fromEntries(registered.map((d) => [d.name, d.places]));
    expect(places).toEqual({
      e: ['body', 'comment'],
      tw: ['body', 'comment', 'palette'],
      yt: ['body', 'comment', 'palette'],
      cc: ['body', 'comment', 'palette'],
      d: ['body'],
    });
  });
});
