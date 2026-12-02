// 홀로라이브 커맨드의 기능을 실제 페이지에서 테스트한다. 아카커맨드(tools/siblings.local.json에 적은 다른 저장소)와 함께 띄워 둔다.
//   node tools/browser/command-check.mjs [--firefox] [basic|settings|scenarios|all]
//   basic: 명령어 팔레트(/cc·/tw·/yt·/settings)·설정 탭, 글쓰기 본문의 /e(목록·그리드)·/tw·/cc·/d, 글 보기 댓글창의 /e
//   settings: 설정 화면에서 명령어 끄기·켜기(팔레트·본문 목록에서 빠짐), 세부 설정(/tw 링크 주소), 공통 설정 동작 버튼, 모두 기본값으로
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
/** 등록하는 명령어 (src/main.js의 COMMANDS 순서)와 설정 목록에 보일 이름 (title에서 끝의 괄호를 뗀 것) */
const COMMANDS = [
  { name: 'e', title: '이모지 입력' },
  { name: 'tw', title: '트위터 링크' },
  { name: 'yt', title: '유튜브 링크' },
  { name: 'cc', title: '엔화 환율' },
  { name: 'd', title: '대화문 입력' },
];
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

/** 열린 설정 화면을 읽는다 (닫혀 있으면 null) */
const readSettings = (page) =>
  page.evaluate(() => {
    const h = document.querySelector('[data-arca-command="settings-panel"]');
    if (!h?.shadowRoot || h.shadowRoot.querySelector('.dialog')?.closest('[hidden]')) return null;
    const root = h.shadowRoot;
    return {
      tabs: [...root.querySelectorAll('[data-script]')].map((t) => t.textContent.replace(/\s+/g, ' ').trim().replace(/v[\d.]+⚠?$/, '') + (t.getAttribute('aria-selected') === 'true' ? '*' : '')),
      items: [...root.querySelectorAll('[data-id]')].map((t) => /** @type {HTMLElement} */ (t).dataset.id),
      names: [...root.querySelectorAll('.nav .tab .tab-name')].map((t) => t.textContent ?? ''),
      states: [...root.querySelectorAll('.nav .tab')].map((t) => t.querySelector('.state')?.textContent ?? ''),
      detail: root.querySelector('.detail')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      note: root.querySelector('.note')?.textContent?.trim() ?? '',
      resetAll: !(/** @type {HTMLButtonElement | null} */ (root.querySelector('.reset-all'))?.disabled),
    };
  });
/** 설정 화면을 열어(openSettings 메시지) 그려질 때까지 기다린다. 닫지 않는다 */
async function openSettings(page, id) {
  await page.evaluate((sid) => window.dispatchEvent(new CustomEvent('arca-command:host', { detail: JSON.stringify({ t: 'openSettings', id: sid, c: 'test#1' }) })), id);
  await sleep(700);
  return readSettings(page);
}
async function closeSettings(page) {
  await page.keyboard.press('Escape');
  await sleep(300);
}
/** 설정 화면을 열어 탭과 항목을 읽고 닫는다 */
async function settingsTabs(page, id) {
  const r = await openSettings(page, id);
  await closeSettings(page);
  return r;
}
/** 열린 설정 화면에서 누른다 @param {string} selector */
const clickSettings = (page, selector) =>
  page.evaluate((sel) => /** @type {HTMLElement | null} */ (document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot?.querySelector(sel))?.click(), selector);
/** 열린 설정 화면에서 고른 명령어의 사용 스위치를 맞춘다 @param {boolean} on */
const setEnabledSwitch = (page, on) =>
  page.evaluate((want) => {
    const box = /** @type {HTMLInputElement | null} */ (document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot?.querySelector('input[data-role="enabled"]'));
    if (box && box.checked !== want) box.click();
  }, on);
/** 열린 설정 화면에서 세부 설정 선택지를 바꾼다 @param {string} key @param {string} value */
const setSelectOption = (page, key, value) =>
  page.evaluate(
    (k, v) => {
      const sel = /** @type {HTMLSelectElement | null} */ (document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot?.querySelector(`select[data-option="${k}"]`));
      if (!sel) return;
      sel.value = v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    },
    key,
    value,
  );
/** 열린 설정 화면에서 목록에 보이는 이름(`트위터 링크`·`공통 설정`)으로 항목을 고른다 */
async function selectItem(page, name) {
  await page.evaluate((n) => {
    const root = document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot;
    const tab = [...(root?.querySelectorAll('.nav .tab') ?? [])].find((t) => t.querySelector('.tab-name')?.textContent === n);
    /** @type {HTMLElement | undefined} */ (tab)?.click();
  }, name);
  await sleep(400);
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
      '설정 목록: 맨 위 공통 설정, 그 아래 명령어를 등록한 순서대로 title로 (공통 설정 members는 항목이 아님)',
      !!s && s.names.join(',') === ['공통 설정', ...COMMANDS.map((c) => c.title)].join(','),
      s?.names.join(','),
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

/** 본문에 글자를 치고 입력 필드 피커를 읽은 뒤 Esc로 닫고 본문을 비운다 */
async function bodyPicker(page, text) {
  await clearBody(page);
  await page.keyboard.type(text);
  await sleep(1500);
  const r = await picker(page);
  await page.keyboard.press('Escape');
  await sleep(300);
  await clearBody(page);
  return r;
}

/** 본문에 /tw 페코를 넣고 넣은 링크 (서브 계정이 있으면 첫 계정) */
async function insertTwitter(page) {
  await clearBody(page);
  await page.keyboard.type('/tw 페코');
  await sleep(2000);
  await page.keyboard.press('Enter');
  await sleep(800);
  if ((await picker(page)).open) {
    await page.keyboard.press('Enter');
    await sleep(800);
  }
  const html = await bodyHtml(page);
  await clearBody(page);
  return (html.match(/https:\/\/[^"<\s]+/) ?? [''])[0];
}

/** 설정 화면: 끄기·켜기, 세부 설정, 공통 설정 동작 버튼, 모두 기본값으로. 끝나면 모두 기본값으로 돌려 둔다 */
async function settings(browser) {
  const page = await openPage(browser);
  handleDialogs(page);
  const logs = collectLogs(page);
  try {
    await page.goto(`${LIST}/write`, { waitUntil: 'domcontentloaded' });
    await setGates(page, {});
    await sleep(6000);
    if (!(await page.$('.fr-element'))) {
      check('글쓰기 화면 본문 에디터', false, page.url());
      return;
    }
    await page.click('.fr-element');
    await sleep(300);

    // 테스트 전 상태를 기본값으로
    await openSettings(page, ME.id);
    await clickSettings(page, '.reset-all');
    await sleep(500);
    await closeSettings(page);

    // --- 끄기
    await openSettings(page, ME.id);
    await selectItem(page, '트위터 링크');
    const head = await readSettings(page);
    const fullTitle = '트위터 링크 (/tw, /x, /트위터)';
    // 상세 머리: 제목, 사용 스위치, 명령어(/tw)
    check('설정 상세: title 전체와 옆에 /tw', !!head?.detail.startsWith(fullTitle) && head.detail.slice(fullTitle.length, fullTitle.length + 10).includes('/tw'), head?.detail.slice(0, 60));
    await setEnabledSwitch(page, false);
    await sleep(600);
    const off = await readSettings(page);
    const twIndex = off?.names.indexOf('트위터 링크') ?? -1;
    check('설정: /tw 끄기 → 목록에 꺼짐', twIndex >= 0 && off?.states[twIndex] === '꺼짐', off?.states.join(','));
    check('설정: 바꾼 값이 있으면 모두 기본값으로를 누를 수 있음', !!off?.resetAll);
    await closeSettings(page);

    const p1 = await paletteNames(page);
    check('꺼진 /tw는 팔레트에 없음 (/yt는 있음)', !p1.includes('/tw') && p1.includes('/yt'), p1.join(' '));
    await page.click('.fr-element');
    const f1 = await bodyPicker(page, '/');
    check('꺼진 /tw는 본문 명령어 목록에 없음 (/yt는 있음)', !f1.items.some((o) => o.startsWith('/tw')) && f1.items.some((o) => o.startsWith('/yt')), f1.items.join(' | '));

    // --- 켜기
    await openSettings(page, ME.id);
    await selectItem(page, '트위터 링크');
    await setEnabledSwitch(page, true);
    await sleep(600);
    await closeSettings(page);
    const p2 = await paletteNames(page);
    check('다시 켠 /tw가 팔레트에 보임', p2.includes('/tw'), p2.join(' '));
    await page.click('.fr-element');
    const f2 = await bodyPicker(page, '/');
    check('다시 켠 /tw가 본문 명령어 목록에 보임', f2.items.some((o) => o.startsWith('/tw')), f2.items.join(' | '));

    // --- 세부 설정: 다시 등록하지 않고 바로 반영
    const before = await insertTwitter(page);
    check('/tw 기본 링크 주소는 x.com', before.startsWith('https://x.com/'), before);
    await openSettings(page, ME.id);
    await selectItem(page, '트위터 링크');
    await setSelectOption(page, 'domain', 'twitter.com');
    await sleep(600);
    await closeSettings(page);
    await page.click('.fr-element');
    const after = await insertTwitter(page);
    check('세부 설정 링크 주소 twitter.com → 넣은 링크에 반영', after.startsWith('https://twitter.com/'), after);

    // --- 공통 설정의 동작 버튼
    await openSettings(page, ME.id);
    await selectItem(page, '공통 설정');
    const common = await readSettings(page);
    check('공통 설정: 멤버 정보 섹션', !!common?.detail.includes('멤버 정보'), common?.detail.slice(0, 120));
    await clickSettings(page, 'button.action[data-scope="common"][data-action="refresh"]');
    let refreshed = '';
    for (let i = 0; i < 20 && !/새로 받았습니다|실패|오류/.test(refreshed); i++) {
      await sleep(500);
      const r = await readSettings(page);
      refreshed = `${r?.note ?? ''} ${r?.detail ?? ''}`;
    }
    check('공통 설정: 멤버 목록 새로 받기 → 결과 안내', /멤버 목록을 새로 받았습니다 \(\d+명\)/.test(refreshed), refreshed.slice(-120));

    // --- 모두 기본값으로
    await clickSettings(page, '.reset-all');
    await sleep(600);
    const reset = await readSettings(page);
    check('모두 기본값으로 → 바꾼 값 없음', !!reset && !reset.resetAll, JSON.stringify(reset?.states));
    await closeSettings(page);
    await page.click('.fr-element');
    const back = await insertTwitter(page);
    check('모두 기본값으로 → 링크 주소가 x.com으로', back.startsWith('https://x.com/'), back);

    await page.$eval('.fr-element', (e) => (e.innerHTML = '<p><br></p>'));
    const errs = logs.filter((l) => /오류|error/i.test(l));
    check('스크립트 오류 로그 없음', errs.length === 0, errs.join(' / '));
  } finally {
    // 다음 테스트에 남지 않게 기본값으로 (설정 화면이 열려 있지 않으면 연다)
    try {
      if (!(await readSettings(page))) await openSettings(page, ME.id);
      await clickSettings(page, '.reset-all');
      await sleep(400);
      await closeSettings(page);
    } catch {}
    await releasePage(browser, page);
  }
}

/** 아카커맨드가 없을 때의 안내 배너 (arca-command-client의 setupClientNotice): 배너 개수·글자·설치하기 버튼·아카커맨드 설치 카드인지(solo)·줄을 넣은 스크립트 */
const notice = (page) =>
  page.evaluate(() => {
    const hosts = document.querySelectorAll('[data-arca-command-notice]');
    const root = hosts[0]?.shadowRoot;
    let entries = [];
    try {
      entries = Object.keys(JSON.parse(hosts[0]?.getAttribute('data-entries') || '{}'));
    } catch {}
    return { count: hosts.length, text: root?.querySelector('.box')?.textContent ?? '', install: !!root?.querySelector('.install'), solo: !!root?.querySelector('.solo'), entries };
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
    check('이어지지 않음 (로드됨 로그 없음)', !logs.some((l) => l.includes('로드됨')), logs.join(' / '));
    const n1 = await notice(page);
    // 아카커맨드 없음 카드는 스크립트 이름 없이 아카커맨드 설치만 알린다 (이 스크립트는 data-entries에 줄을 넣는다)
    check('안내 배너: 아카커맨드 설치 카드', n1.count === 1 && n1.solo && n1.entries.includes(ME.name) && n1.text.includes('아카커맨드를 설치'), JSON.stringify(n1));
    check('안내 배너에 설치하기 버튼', n1.install);
    await page.evaluate(() => /** @type {HTMLElement | null} */ (document.querySelector('[data-arca-command-notice]')?.shadowRoot?.querySelector('.close'))?.click());
    await sleep(300);
    check('닫기 → 배너가 사라짐', (await notice(page)).count === 0);

    // 2. 아카커맨드가 지연 로드
    await run('아카커맨드 3초 늦게', { 'arca-command': 3000 }, 1500);
    check('아카커맨드가 뜨기 전에는 이어지지 않음', !logs.some((l) => l.includes('로드됨')));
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
  if (what === 'settings' || what === 'all') await settings(browser);
  if (what === 'scenarios' || what === 'all') await scenarios(browser);
});
console.log(fails ? `실패 ${fails}` : '모두 통과');
process.exitCode = fails ? 1 : 0;
