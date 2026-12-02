// 홀로라이브 커맨드의 기능을 실제 페이지에서 테스트한다. 아카커맨드(tools/siblings.local.json에 적은 다른 저장소)와 함께 띄워 둔다.
//   node tools/browser/command-check.mjs [--firefox] [basic|scenarios|all]
//   basic: 명령어 팔레트(/cc·/tw·/yt·/settings)·설정 탭, 글쓰기 본문의 /e(목록·그리드)·/tw·/cc·/d, 글 보기 댓글창의 /e
//   scenarios: 아카커맨드 없음(안내 배너·닫기)·지연 로드, 홀로라이브 커맨드가 지연 로드
// 테스트용 개발 서버(`pnpm dev:test`)의 스크립트를 설치(`browser:install`)해 두고 쓴다. 테스트 채널은 아카라이브 메인 페이지에서 처음 보이는 채널이다.
// scenarios는 디버그 빌드의 디버그 게이트(platform/debug-gate.js, localStorage `arca-command:debug-start:<id>`)로 뜨는 순서를 바꾼다.
// 사이트에 남는 동작은 하지 않는다 (글·댓글 등록 없음, 쓴 본문·댓글은 비운다. withBrowser가 쓰기 요청도 막는다).
// 브라우저는 닫지 않는다. 닫을지는 턴이 끝날 때 정한다.
import { articleLinkSelector, devPorts, findTestChannel, handleDialogs, ignoreBrokenPipe, openPage, pickBrowser, releasePage, scriptLogPrefix } from './profiles.mjs';

ignoreBrokenPipe();
const { mod, rest } = await pickBrowser();
const { withBrowser } = mod;
const what = rest[0] ?? 'all';

const ME = { id: 'hololive-command', name: '홀로라이브 커맨드' };
const IDS = ['arca-command', ME.id];

const served = Object.keys(devPorts());
const lacking = IDS.filter((id) => !served.includes(id));
if (lacking.length)
  throw new Error(
    `테스트 서버에 ${lacking.join(', ')}이(가) 없다. 아카커맨드는 tools/siblings.local.json에 적어야 함께 뜬다. \`pnpm dev:test\`를 다시 띄운 뒤 \`pnpm browser:install\``,
  );

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'OK ' : 'FAIL'} ${name}${extra ? ` — ${String(extra).slice(0, 300)}` : ''}`);
  if (!ok) fails++;
};
/** 테스트할 채널의 글 목록 주소 (withBrowser 안에서 정한다) */
let LIST = '';

/** 섀도 호스트의 shadow 텍스트 */
const hostText = (page, name) =>
  page.evaluate((n) => {
    const h = [...document.querySelectorAll(`[data-arca-command="${n}"]`)].find((x) => x.shadowRoot);
    if (!h?.shadowRoot) return null;
    return [...h.shadowRoot.childNodes].filter((c) => c.nodeName !== 'STYLE').map((c) => c.textContent).join(' ').replace(/\s+/g, ' ').trim();
  }, name);
/** 섀도 호스트의 보이는 목록 항목 */
const options = (page, name) =>
  page.evaluate((n) => {
    const h = [...document.querySelectorAll(`[data-arca-command="${n}"]`)].find((x) => x.shadowRoot);
    if (!h) return null;
    const panel = h.shadowRoot.querySelector('[role="dialog"], .palette, .picker');
    if (panel && panel.hidden) return [];
    return [...h.shadowRoot.querySelectorAll('[role="option"]')].map((o) => o.textContent.replace(/\s+/g, ' ').trim());
  }, name);
/** 입력 필드 피커(command-list)의 모양: 열렸는지·목록/그리드·항목·이미지(canvas) 수 */
const picker = (page) =>
  page.evaluate(() => {
    const h = document.querySelector('[data-arca-command="command-list"]');
    const p = h?.shadowRoot?.querySelector('.picker');
    if (!p || p.hidden) return { open: false, layout: null, items: [], canvases: 0 };
    return {
      open: true,
      layout: p.dataset.layout,
      items: [...p.querySelectorAll('[role="option"]')].map((o) => o.textContent.replace(/\s+/g, ' ').trim()),
      canvases: p.querySelectorAll('canvas').length,
    };
  });

/** 명령어 팔레트를 열어 명령어 이름 목록 */
async function paletteNames(page) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('/');
  await sleep(700);
  const names = (await options(page, 'command-palette')) ?? [];
  await page.keyboard.press('Escape');
  await sleep(300);
  return names.map((n) => (n.match(/^\/[a-z]+/) ?? [n])[0]);
}

/** 명령어 팔레트에 글자를 치고 Enter (팔레트는 실행 뒤 닫힌다) */
async function paletteRun(page, text, wait = 1000) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('/');
  await sleep(500);
  await page.keyboard.type(text);
  await sleep(1500);
  await page.keyboard.press('Enter');
  await sleep(wait);
}

/** 설정 화면을 열어(openSettings 메시지) 탭과 항목을 읽고 닫는다 */
async function settingsTabs(page, id) {
  await page.evaluate((sid) => window.dispatchEvent(new CustomEvent('arca-command:host', { detail: JSON.stringify({ t: 'openSettings', id: sid, c: 'test#1' }) })), id);
  await sleep(700);
  const r = await page.evaluate(() => {
    const h = document.querySelector('[data-arca-command="settings-panel"]');
    if (!h?.shadowRoot) return null;
    const root = h.shadowRoot;
    return {
      tabs: [...root.querySelectorAll('[data-script]')].map((t) => t.textContent.replace(/\s+/g, ' ').trim().replace(/v[\d.]+$/, '') + (t.getAttribute('aria-selected') === 'true' ? '*' : '')),
      items: [...root.querySelectorAll('[data-id]')].map((t) => /** @type {HTMLElement} */ (t).dataset.id),
    };
  });
  await page.keyboard.press('Escape');
  await sleep(300);
  return r;
}

/** 스크립트 로그를 모은다 */
function collectLogs(page) {
  const logs = [];
  page.on('console', (m) => {
    const t = m.text();
    if (scriptLogPrefix(t)) logs.push(t);
  });
  return logs;
}

/** 디버그 게이트 (platform/debug-gate.js) */
async function setGates(page, gates) {
  await page.evaluate(
    (g, ids) => {
      for (const id of ids) {
        const v = g[id];
        if (v == null) localStorage.removeItem(`arca-command:debug-start:${id}`);
        else localStorage.setItem(`arca-command:debug-start:${id}`, String(v));
      }
    },
    gates,
    IDS,
  );
}

/** 본문을 비우고 첫 줄에 커서를 둔다 (임시 저장에서 되살아난 본문이 있을 수 있다) */
async function clearBody(page) {
  await page.evaluate(() => {
    const el = /** @type {HTMLElement} */ (document.querySelector('.fr-element'));
    el.innerHTML = '<p><br></p>';
    el.focus();
    const r = document.createRange();
    r.setStart(/** @type {Element} */ (el.firstElementChild), 0);
    r.collapse(true);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
  });
}
const bodyHtml = (page) => page.$eval('.fr-element', (e) => e.innerHTML);

async function basic(browser) {
  const page = await openPage(browser);
  handleDialogs(page);
  const logs = collectLogs(page);
  try {
    // --- 글 목록: 명령어 팔레트·설정 화면
    await page.goto(LIST, { waitUntil: 'domcontentloaded' });
    await setGates(page, {});
    // 두 스크립트가 연결되고 멤버 목록을 받을 때까지 (개발 서버라 처음에는 늦을 수 있다)
    await sleep(6000);
    const names = await paletteNames(page);
    check('명령어 팔레트: 홀로라이브 커맨드의 명령어와 /settings', ['/cc', '/tw', '/yt', '/settings'].every((n) => names.includes(n)), names.join(' '));
    check('명령어 팔레트: 팔레트에서 못 쓰는 명령어(/e·/d)는 없음', !names.includes('/e') && !names.includes('/d'), names.join(' '));

    const s = await settingsTabs(page, ME.id);
    check('설정 화면: 홀로라이브 커맨드 탭이 열림', !!s && s.tabs.includes(`${ME.name}*`), JSON.stringify(s?.tabs));
    check(
      '설정 목록: 맨 위 공통 설정, 그 아래 기능 (의존 모듈 members는 항목이 아님)',
      !!s &&
        s.items[0] === '#common' &&
        !s.items.includes('members') &&
        ['emoji-command', 'twitter-command', 'youtube-command', 'exchange-command', 'dialogue-command'].every((id) => s.items.includes(id)),
      s?.items.join(','),
    );

    await paletteRun(page, 'cc 1000');
    const toast = await hostText(page, 'toast');
    check('팔레트 /cc 1000 → 아카커맨드 토스트', !!toast && /엔|원|¥|₩/.test(toast), toast);

    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('/');
    await sleep(500);
    await page.keyboard.type('tw 페코');
    await sleep(1500);
    const tw = (await options(page, 'command-palette')) ?? [];
    check('팔레트 /tw 페코 → 멤버 후보', tw.some((o) => o.includes('페코')), tw.slice(0, 3).join(' | '));
    await page.keyboard.press('Escape');
    await sleep(300);

    // --- 글쓰기 본문
    await page.goto(`${LIST}/write`, { waitUntil: 'domcontentloaded' });
    await sleep(4500);
    const hasEditor = await page.$('.fr-element');
    check('글쓰기 화면 본문 에디터', !!hasEditor, page.url());
    if (hasEditor) {
      // 사용자처럼 본문을 눌러 커서를 둔다 (page.focus만 하면 갓 연 에디터의 커서가 <p> 밖에 있다)
      await page.click('.fr-element');
      await sleep(300);
      await clearBody(page);

      await page.keyboard.type('/e 페코');
      await sleep(1500);
      const e1 = await picker(page);
      check('본문 /e 페코 → 멤버 후보 목록', e1.layout === 'list' && e1.items.some((o) => o.includes('페코')), e1.items.slice(0, 3).join(' | '));
      await page.keyboard.press('Enter');
      await sleep(800);
      const body1 = await bodyHtml(page);
      check('후보를 고르면 본문에 이모지', !body1.includes('/e 페코') && body1.includes('👯'), body1.slice(0, 120));

      await page.keyboard.type(' /e');
      await sleep(600);
      await page.keyboard.press('Enter');
      await sleep(1200);
      const e2 = await picker(page);
      check('본문 /e + Enter → 그리드 피커', e2.layout === 'grid' && e2.items.length > 10, `${e2.layout} ${e2.items.length}`);
      await page.keyboard.press('Escape');
      await sleep(400);
      if ((await picker(page)).open) {
        await page.keyboard.press('Escape');
        await sleep(300);
      }
      await clearBody(page);

      await page.keyboard.type('/tw 페코');
      await sleep(2500);
      const t1 = await picker(page);
      check('본문 /tw 페코 → 멤버 후보 (프로필 사진)', t1.items.some((o) => o.includes('페코')) && t1.canvases > 0, `${t1.items.slice(0, 2).join(' | ')} canvas ${t1.canvases}`);
      await page.keyboard.press('Enter');
      await sleep(800);
      if ((await picker(page)).open) {
        // 서브 계정이 있으면 두 번째 단계 목록이 뜬다: 첫 계정을 고른다
        await page.keyboard.press('Enter');
        await sleep(800);
      }
      const body2 = await bodyHtml(page);
      check('/tw 후보를 고르면 본문에 링크', !body2.includes('/tw 페코') && /x\.com|twitter\.com/.test(body2), body2.slice(0, 200));
      await clearBody(page);

      await page.keyboard.type('/cc 1000');
      await sleep(1500);
      const c1 = await picker(page);
      check('본문 /cc 1000 → 환율 후보', c1.items.length > 0, c1.items.slice(0, 2).join(' | '));
      await page.keyboard.press('Enter');
      await sleep(600);
      const body3 = await page.$eval('.fr-element', (e) => e.textContent ?? '');
      check('환율 후보를 고르면 텍스트로 바뀜', !body3.includes('/cc 1000') && body3.trim().length > 0, body3.slice(-60));
      await clearBody(page);

      await page.keyboard.type('/d');
      await sleep(800);
      await page.keyboard.press('Enter');
      await sleep(1500);
      const editor = await hostText(page, 'dialogue-editor');
      check('본문 /d → 대화문 에디터', !!editor && editor.length > 10, editor?.slice(0, 80));
      await page.keyboard.press('Escape');
      await sleep(400);
      await page.keyboard.press('Escape');
      await sleep(400);
      // 쓴 본문을 비운다 (임시 저장에 남지 않게)
      await page.$eval('.fr-element', (e) => (e.innerHTML = '<p><br></p>'));
    }

    // --- 글 보기 댓글창
    await page.goto(LIST, { waitUntil: 'domcontentloaded' });
    await sleep(2500);
    const href = await page.$eval(articleLinkSelector(LIST), (a) => /** @type {HTMLAnchorElement} */ (a).href).catch(() => null);
    if (href) {
      await page.goto(href, { waitUntil: 'domcontentloaded' });
      await sleep(4000);
      const box = await page.$('textarea.reply-form-textarea');
      if (box) {
        await page.focus('textarea.reply-form-textarea');
        await page.keyboard.type('/e 페코');
        await sleep(1500);
        const list = (await picker(page)).items;
        check('댓글창 /e 페코 → 멤버 후보', list.some((o) => o.includes('페코')), list.slice(0, 3).join(' | '));
        await page.keyboard.press('Escape');
        await sleep(300);
        // 쓴 글자를 지운다 (등록하지 않는다)
        await page.$eval('textarea.reply-form-textarea', (t) => {
          /** @type {HTMLTextAreaElement} */ (t).value = '';
          /** @type {HTMLTextAreaElement} */ (t).blur();
        });
      } else console.log('(댓글창 없음: 로그인하지 않았거나 댓글을 막은 글)');
    }
    const errs = logs.filter((l) => /오류|error/i.test(l));
    check('스크립트 오류 로그 없음', errs.length === 0, errs.join(' / '));
  } finally {
    await releasePage(browser, page);
  }
}

/** 아카커맨드가 없을 때의 안내 배너 (arca-command-client의 setupClientNotice): 배너 개수·글자·설치하기 버튼 */
const notice = (page) =>
  page.evaluate(() => {
    const hosts = document.querySelectorAll('[data-arca-command-notice]');
    const root = hosts[0]?.shadowRoot;
    return { count: hosts.length, text: root?.querySelector('.lines')?.textContent ?? '', install: !!root?.querySelector('.install') };
  });

async function scenarios(browser) {
  const page = await openPage(browser);
  handleDialogs(page);
  const logs = collectLogs(page);
  const run = async (title, gates, wait) => {
    await page.goto(LIST, { waitUntil: 'domcontentloaded' });
    await setGates(page, gates);
    logs.length = 0;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sleep(wait);
    console.log(`--- ${title}`);
  };
  try {
    // 1. 아카커맨드 없음 (다시 보지 않기는 GM 저장소에 남으므로 누르지 않는다)
    await run('아카커맨드 없음', { 'arca-command': 'off' }, 3500);
    check('기능을 실행하지 않음', !logs.some((l) => l.includes('기능 실행')), logs.join(' / '));
    const n1 = await notice(page);
    check('안내 배너에 이 스크립트 이름', n1.count === 1 && n1.text.includes(ME.name), JSON.stringify(n1));
    check('안내 배너에 설치하기 버튼', n1.install);
    await page.evaluate(() => /** @type {HTMLElement | null} */ (document.querySelector('[data-arca-command-notice]')?.shadowRoot?.querySelector('.close'))?.click());
    await sleep(300);
    check('닫기 → 배너가 사라짐', (await notice(page)).count === 0);

    // 2. 아카커맨드가 지연 로드
    await run('아카커맨드 3초 늦게', { 'arca-command': 3000 }, 1500);
    check('아카커맨드가 뜨기 전에는 기능 없음', !logs.some((l) => l.includes('기능 실행')));
    await sleep(4000);
    check('이어진 뒤 안내 배너 없음', (await notice(page)).count === 0);
    const p2 = await paletteNames(page);
    check('늦게 뜬 아카커맨드에 이어짐', ['/cc', '/tw', '/settings'].every((n) => p2.includes(n)), p2.join(' '));

    // 3. 홀로라이브 커맨드가 지연 로드
    await run('홀로라이브 커맨드 3초 늦게', { [ME.id]: 3000 }, 1000);
    const p3a = await paletteNames(page);
    check('뜨기 전에는 /settings만', p3a.includes('/settings') && !p3a.includes('/tw'), p3a.join(' '));
    await sleep(4500);
    const p3 = await paletteNames(page);
    check('늦게 뜬 명령어가 보임', ['/cc', '/tw'].every((n) => p3.includes(n)), p3.join(' '));
  } finally {
    await setGates(page, {}).catch(() => {});
    await releasePage(browser, page);
  }
}

await withBrowser(async (browser) => {
  const finder = await openPage(browser);
  LIST = await findTestChannel(finder);
  console.log(`테스트 채널: ${LIST}`);
  await releasePage(browser, finder);
  if (what === 'basic' || what === 'all') await basic(browser);
  if (what === 'scenarios' || what === 'all') await scenarios(browser);
});
console.log(fails ? `실패 ${fails}` : '모두 통과');
process.exitCode = fails ? 1 : 0;
