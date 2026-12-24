// 홀로라이브 커맨드의 기능을 실제 페이지(글쓰기 화면)에서 테스트한다. 아카커맨드(tools/siblings.local.json에 적은 다른 저장소)와 함께 띄워 둔다.
//   node tools/browser/command-check.mjs [--firefox]
// 이 저장소가 책임지는 것만 본다: 명령어의 결과(팔레트 /cc, 본문 /e·/tw·/cc·/d), 세부 설정을 실행할 때마다 읽는지.
// 팔레트·설정 화면·켜기/끄기·안내 배너·연결 순서는 아카커맨드가 테스트하고, 등록 정보(이름·title·쓸 수 있는 곳)는 src/main.test.js가,
// 공통 설정 동작 버튼은 src/common/members/index.test.js가 본다.
// 고정 대기 없이 검사할 상태가 될 때까지 기다린다(until). 한도를 넘으면 마지막 상태로 FAIL을 낸다.
// 테스트용 개발 서버(`pnpm dev:test`)의 스크립트를 설치(`browser:install`)해 두고 쓴다. 테스트 채널은 아카라이브 메인 페이지에서 처음 보이는 채널이다.
// 사이트에 남는 동작은 하지 않는다 (글·댓글 등록 없음, 쓴 본문은 비운다. withBrowser가 쓰기 요청도 막는다).
// 브라우저는 닫지 않는다. 닫을지는 턴이 끝날 때 정한다.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { devPorts, findTestChannel, handleDialogs, ignoreBrokenPipe, openPage, pickBrowser, releasePage, scriptLogPrefix } from './profiles.mjs';

const startedAt = Date.now();
ignoreBrokenPipe();
const { mod } = await pickBrowser();
const { withBrowser } = mod;

const ME = { id: 'hololive-command', name: '홀로라이브 커맨드' };
const IDS = ['arca-command', ME.id];

const served = Object.keys(devPorts());
const lacking = IDS.filter((id) => !served.includes(id));
if (lacking.length)
  throw new Error(
    `테스트 서버에 ${lacking.join(', ')}이(가) 없다. 아카커맨드는 tools/siblings.local.json에 적어야 함께 뜬다. \`pnpm dev:test\`를 다시 띄운 뒤 \`pnpm browser:install\``,
  );

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** 기다림의 기본 한도 */
const TIMEOUT = 3000;
/** 페이지 로드·스크립트 연결·멤버 목록처럼 네트워크가 걸리는 첫 대기의 한도 */
const LOAD_TIMEOUT = 20000;
/**
 * read()의 상태가 ok를 만족할 때까지 기다려 그 상태를 돌려준다. 한도를 넘으면 던지지 않고 마지막 상태를 돌려준다(check가 FAIL로 보인다)
 * @template T @param {() => Promise<T>} read @param {(state: T) => unknown} ok @returns {Promise<T>}
 */
async function until(read, ok, timeout = TIMEOUT) {
  const end = Date.now() + timeout;
  for (;;) {
    const state = await read();
    let done = false;
    try {
      done = !!ok(state);
    } catch {}
    if (done || Date.now() >= end) return state;
    await sleep(30);
  }
}
/** 화면이 두 번 그려질 때까지. '일어나지 않아야 하는 것'은 긍정적 결과를 기다린 뒤 이것을 지나고 본다 */
const twoFrames = (page) =>
  page.evaluate(
    () =>
      new Promise((r) => {
        // 탭이 가려지면 requestAnimationFrame이 오지 않으므로 타이머로도 끝낸다
        setTimeout(r, 200);
        requestAnimationFrame(() => requestAnimationFrame(() => r(null)));
      }),
  );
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

/** 열린 설정 화면의 왼쪽 목록 이름과 링크 주소 값 (닫혀 있으면 null) */
const readSettings = (page) =>
  page.evaluate(() => {
    const h = document.querySelector('[data-arca-command="settings-panel"]');
    if (!h?.shadowRoot || h.shadowRoot.querySelector('.dialog')?.closest('[hidden]')) return null;
    const root = h.shadowRoot;
    return {
      names: [...root.querySelectorAll('.nav .tab-name')].map((e) => e.textContent),
      domain: /** @type {HTMLSelectElement | null} */ (root.querySelector('select[data-option="domain"]'))?.value ?? null,
      // act 뒤 아직 리렌더하지 않았는지
      stale: !!root.querySelector('.detail [data-old]'),
    };
  });
/** 설정 화면을 열어(openSettings 메시지) 이 스크립트의 항목이 보일 때까지 기다린다. 닫지 않는다 */
async function openSettings(page, id) {
  await page.evaluate((sid) => window.dispatchEvent(new CustomEvent('arca-command:host', { detail: JSON.stringify({ t: 'openSettings', id: sid, c: 'test#1' }) })), id);
  return until(
    () => readSettings(page),
    (s) => s?.names.includes('트위터 링크'),
    LOAD_TIMEOUT,
  );
}
async function closeSettings(page) {
  await page.keyboard.press('Escape');
  await until(
    () => readSettings(page),
    (s) => !s,
  );
}
/**
 * 열린 설정 화면에서 누르거나(value 없음) 선택지를 바꾸고, 스크립트가 처리해 상세가 리렌더될 때까지 기다린다
 * @param {string} selector @param {string | null} [value]
 */
async function changeSettings(page, selector, value = null) {
  await page.evaluate(
    (sel, v) => {
      const root = document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot;
      root?.querySelector('.detail')?.firstElementChild?.setAttribute('data-old', '');
      const el = /** @type {HTMLSelectElement | null | undefined} */ (root?.querySelector(sel));
      if (!el) return;
      if (v == null) el.click();
      else {
        el.value = v;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    },
    selector,
    value,
  );
  return until(
    () => readSettings(page),
    (s) => s && !s.stale,
  );
}
/** 열린 설정 화면에서 목록에 보이는 이름(`트위터 링크`)으로 항목을 고른다 */
async function selectItem(page, name) {
  await page.evaluate((n) => {
    const root = document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot;
    const tab = [...(root?.querySelectorAll('.nav .tab') ?? [])].find((t) => t.querySelector('.tab-name')?.textContent === n);
    /** @type {HTMLElement | undefined} */ (tab)?.click();
  }, name);
  await until(
    () => readSettings(page),
    (s) => s?.domain != null,
  );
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
/** 본문 가운데를 누른다. page.click은 탭이 가려지면 화면에 보이는지 확인(IntersectionObserver)하다 멈춘다 */
async function clickBody(page) {
  const at = await page.$eval('.fr-element', (el) => {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(at.x, at.y);
}
const bodyHtml = (page) => page.$eval('.fr-element', (e) => e.innerHTML);

const bodyText = (page) => page.$eval('.fr-element', (e) => e.textContent ?? '');

/** 본문에 /tw 페코를 쳐서 후보(항목·사진 수)를 읽고, 첫 후보를 골라 넣은 링크를 얻는다 (서브 계정이 있으면 첫 계정) */
async function insertTwitter(page) {
  await clearBody(page);
  await page.keyboard.type('/tw 페코');
  const found = await until(
    () => picker(page),
    (p) => p.items.some((o) => o.includes('페코')) && p.canvases > 0,
    LOAD_TIMEOUT,
  );
  const read = async () => ({ html: await bodyHtml(page), items: (await picker(page)).items });
  const sub = (r) => r.items.some((o) => o.includes('서브 계정'));
  await page.keyboard.press('Enter');
  let state = await until(read, (r) => r.html.includes('https://') || sub(r));
  if (sub(state)) {
    await page.keyboard.press('Enter');
    state = await until(read, (r) => r.html.includes('https://'));
  }
  await clearBody(page);
  return { found, link: (state.html.match(/https:\/\/[^"<\s]+/) ?? [''])[0] };
}

/** 모두 기본값으로 (테스트 앞뒤로 설정을 비워 둔다. 설정 화면이 열려 있지 않으면 열고 닫는다) */
async function resetSettings(page) {
  if (!(await readSettings(page))) await openSettings(page, ME.id);
  await changeSettings(page, '.reset-all');
  await closeSettings(page);
}

/** 🍕 같은 이모지 하나의 twemoji 이미지 경로(path의 d). 이미지에는 이모지 글자가 남지 않아 원본과 견준다 */
async function twemojiPaths(emoji) {
  const source = readFileSync(new URL('../../src/ui/twemoji.js', import.meta.url), 'utf8');
  const version = source.match(/TWEMOJI_VERSION = '([^']+)'/)?.[1];
  const res = await fetch(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@${version}/assets/svg/${emoji.codePointAt(0).toString(16)}.svg`);
  return [...(await res.text()).matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join();
}

await withBrowser(async (browser) => {
  const finder = await openPage(browser);
  const LIST = await findTestChannel(finder);
  console.log(`테스트 채널: ${LIST}`);
  await releasePage(browser, finder);

  const page = await openPage(browser);
  await page.bringToFront();
  handleDialogs(page);
  const logs = collectLogs(page);
  try {
    // --- 글쓰기 화면. 두 스크립트가 연결되고(로드 로그) 에디터가 뜰 때까지
    await page.goto(`${LIST}/write`, { waitUntil: 'domcontentloaded' });
    const ready = await until(
      async () => ({ editor: !!(await page.$('.fr-element')), me: logs.some((l) => l.includes('[HololiveCommand]') && l.includes('로드됨')) }),
      (r) => r.editor && r.me,
      LOAD_TIMEOUT,
    );
    if (!ready.editor) {
      check('글쓰기 화면 본문 에디터', false, page.url());
      return;
    }
    await resetSettings(page);

    // --- 명령어 팔레트 (본문에서 포커스를 뗀 뒤 `/`)
    await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement)?.blur());
    await page.keyboard.press('/');
    const opened = await until(
      () => options(page, 'command-palette'),
      (o) => o?.some((x) => x.startsWith('/cc')),
    );
    if (!opened?.length) {
      check('명령어 팔레트 열기', false, JSON.stringify(opened));
      return;
    }
    await page.keyboard.type('cc 1000');
    await until(
      () => options(page, 'command-palette'),
      (o) => o?.some((x) => x.includes('1,000')),
      LOAD_TIMEOUT,
    );
    await page.keyboard.press('Enter');
    const toast = await until(
      () => hostText(page, 'toast'),
      (t) => /엔|원|¥|₩/.test(t),
    );
    check('팔레트 /cc 1000 → 환율 알림', !!toast && /엔|원|¥|₩/.test(toast), toast);

    // --- 글쓰기 본문
    // 사용자처럼 본문을 눌러 커서를 둔다 (page.focus만 하면 갓 연 에디터의 커서가 <p> 밖에 있다)
    await clickBody(page);
    await clearBody(page);

    /** 입력 필드 피커가 ok를 만족할 때까지 */
    const untilPicker = (ok, timeout) => until(() => picker(page), ok, timeout);
    /** 명령어 목록에 name이 보일 때까지 (Enter를 치기 전에) */
    const untilNamed = (name) => untilPicker((p) => p.items.some((o) => o.includes(`${name} `)));

    await page.keyboard.type('/e 페코');
    const e1 = await untilPicker((p) => p.layout === 'list' && p.items.some((o) => o.includes('페코')), LOAD_TIMEOUT);
    await page.keyboard.press('Enter');
    const body1 = await until(
      () => bodyHtml(page),
      (h) => !h.includes('/e 페코') && h.includes('👯'),
    );
    check(
      '본문 /e 페코 → 멤버 후보 목록, 고르면 이모지',
      e1.layout === 'list' && e1.items.some((o) => o.includes('페코')) && !body1.includes('/e 페코') && body1.includes('👯'),
      `${e1.items.slice(0, 3).join(' | ')} → ${body1.slice(0, 120)}`,
    );

    await page.keyboard.type(' /e');
    await untilNamed('/e');
    await page.keyboard.press('Enter');
    const e2 = await untilPicker((p) => p.layout === 'grid' && p.items.length > 10);
    check('본문 /e + Enter → 기수·유닛 그리드', e2.layout === 'grid' && e2.items.length > 10, `${e2.layout} ${e2.items.length}`);
    await page.keyboard.press('Escape');
    await untilPicker((p) => !p.open);
    await clearBody(page);

    const tw = await insertTwitter(page);
    check(
      '본문 /tw 페코 → 멤버 후보 (프로필 사진), 고르면 링크 (기본 x.com)',
      tw.found.items.some((o) => o.includes('페코')) && tw.found.canvases > 0 && tw.link.startsWith('https://x.com/'),
      `${tw.found.items.slice(0, 2).join(' | ')} canvas ${tw.found.canvases} → ${tw.link}`,
    );

    // 세부 설정은 등록할 때가 아니라 실행할 때마다 읽는다: 바꾸면 다시 등록하지 않아도 바로 반영
    await openSettings(page, ME.id);
    await selectItem(page, '트위터 링크');
    await changeSettings(page, 'select[data-option="domain"]', 'twitter.com');
    await closeSettings(page);
    await clickBody(page);
    const after = (await insertTwitter(page)).link;
    check('세부 설정 링크 주소 twitter.com → 넣은 링크에 반영', after.startsWith('https://twitter.com/'), after);

    await page.keyboard.type('/cc 1000');
    const c1 = await untilPicker((p) => p.items.some((o) => o.includes('1,000')));
    await page.keyboard.press('Enter');
    const body3 = await until(
      () => bodyText(page),
      (t) => !t.includes('/cc 1000') && t.trim(),
    );
    check(
      '본문 /cc 1000 → 환율 후보, 고르면 텍스트',
      c1.items.some((o) => o.includes('1,000')) && !body3.includes('/cc 1000') && body3.trim().length > 0,
      `${c1.items.slice(0, 2).join(' | ')} → ${body3.slice(-60)}`,
    );
    await clearBody(page);

    await page.keyboard.type('/d');
    await untilNamed('/d');
    await page.keyboard.press('Enter');

    /** 대화문 에디터의 줄 (none: 화자가 없는 줄) */
    const dialogueRows = () =>
      page.evaluate(() =>
        Array.from(document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelectorAll('.row'), (row) => ({
          other: row.querySelector('.who').classList.contains('other'),
          none: row.querySelector('.who').classList.contains('none'),
          name: row.querySelector('button.name').textContent,
          text: row.querySelector('.say').value,
          emoji: row.querySelector('.glyph').textContent,
          paths: [...row.querySelectorAll('.glyph svg path')].map((x) => x.getAttribute('d')).join(),
        })),
      );
    const rowNames = (rows) => rows.map((r) => r.name).join(',');
    /** 에디터 화면: 제목, 열렸는지, 안내문, 포커스 */
    const editorState = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-arca-command="dialogue-editor"]')?.shadowRoot;
        if (!r) return { open: false };
        return {
          open: !r.querySelector('.backdrop').hidden,
          title: r.querySelector('.title').textContent,
          hint: r.querySelector('.foot .hint').textContent,
          focus: r.activeElement?.className ?? '',
          crop: !r.querySelector('.crop-back').hidden,
        };
      });
    /** 화자 목록. 닫혀 있으면 null */
    const menu = () =>
      page.evaluate(() => {
        const r = document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot;
        const m = r.querySelector('.menu');
        if (m.hidden) return null;
        const items = Array.from(m.querySelectorAll('.menu-item'));
        return {
          title: m.querySelector('.menu-title').textContent,
          labels: items.map((x) => x.querySelector('.label').textContent),
          keys: items.map((x) => x.querySelector('.key').textContent).join(''),
          focus: items.indexOf(r.activeElement),
        };
      });
    /** 피커(멤버: dialogue-picker, 기타 화자: dialogue-emoji-picker). 닫혀 있으면 null */
    const dpicker = (host) =>
      page.evaluate((h) => {
        const root = document.querySelector(`[data-arca-command="${h}"]`)?.shadowRoot;
        const p = root?.querySelector('.picker');
        if (!p || p.hidden) return null;
        const t = p.querySelector('.toggle');
        const shown = (sel) => {
          const e = p.querySelector(sel);
          return !!e && !e.hidden;
        };
        return {
          items: Array.from(p.querySelectorAll('[role="option"]'), (o) => o.textContent.trim()),
          secs: Array.from(p.querySelectorAll('.sec'), (e) => e.textContent.trim()),
          pressed: t?.getAttribute('aria-pressed'),
          chip: p.querySelector('.flags .flag')?.className ?? '',
          query: p.querySelector('.search').value,
          status: p.querySelector('.status').textContent,
          focus: root.activeElement?.className ?? '',
          strip: p.querySelectorAll('.strip:not([hidden]) .spk').length,
          addOther: shown('.add-other'),
          title: p.querySelector('.o-title')?.textContent ?? '',
          note: shown('.o-note') ? p.querySelector('.o-note').textContent : '',
          all: shown('.o-all') ? `${p.querySelector('.o-all').textContent}:${p.querySelector('.o-all input').checked}` : '',
          hasIcon: !!p.querySelector('.o-icon.has'),
          photo: !!p.querySelector('.o-icon canvas'),
        };
      }, host);
    const members = () => dpicker('dialogue-picker');
    const other = () => dpicker('dialogue-emoji-picker');
    /** 키를 누른다. 기다릴 것이 있으면 뒤에서 until*로 기다린다 */
    const press = async (key, mod) => {
      if (mod) await page.keyboard.down(mod);
      await page.keyboard.press(key);
      if (mod) await page.keyboard.up(mod);
    };
    const type = (text) => page.keyboard.type(text);
    const selectAll = () => press('a', 'Control');
    const untilEditor = (ok, timeout) => until(editorState, ok, timeout);
    const untilRows = (ok) => until(dialogueRows, ok);
    const untilMenu = (ok) => until(menu, ok);
    const untilMembers = (ok, timeout) => until(members, ok, timeout);
    const untilOther = (ok, timeout) => until(other, ok, timeout);
    /** 대사 칸에 포커스가 오고 창이 모두 닫힐 때까지 */
    const untilSay = async () => {
      await untilEditor((e) => e.focus === 'say');
      await until(
        async () => !(await members()) && !(await other()) && !(await menu()),
        (closed) => closed,
      );
    };

    const m0 = await untilMembers((m) => m?.items.length > 10 && m.focus === 'search', LOAD_TIMEOUT);
    const s0 = await editorState();
    const r0 = await dialogueRows();
    check(
      '본문 /d → 화자 없는 한 줄과 멤버 피커',
      s0.open && s0.title === '대화문 만들기' && r0.length === 1 && r0[0].none && r0[0].name === '화자 고르기' && m0?.items.length > 10 && m0.addOther,
      `${s0.title} ${JSON.stringify(r0)} ${m0?.items.length}`,
    );
    // 멤버 피커의 졸업 멤버 포함 버튼: 검색창에 -g + Enter로 켜면 버튼이 눌리고 검색어는 비워지며 후보가 늘어난다 (졸업 멤버가 있을 때)
    await type('-g');
    await press('Enter');
    const g1 = await untilMembers((m) => m?.pressed === 'true' && m.query === '');
    check(
      '대화문 피커 -g + Enter → 졸업 멤버 포함',
      m0?.pressed === 'false' && m0.chip === 'flag' && g1?.pressed === 'true' && g1.chip === 'flag on' && g1.query === '' && g1.items.length >= m0.items.length,
      `${m0?.items.length} → ${g1?.pressed} ${g1?.chip} ${g1?.items.length}`,
    );
    // 피커의 빈 곳(상태 표시줄)을 눌러도 검색창 포커스가 남아 -g + Enter가 다시 듣는다
    const statusAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-picker"]').shadowRoot.querySelector('.status').getBoundingClientRect();
      return { x: r.x + r.width - 4, y: r.y + r.height / 2 };
    });
    await page.mouse.click(statusAt.x, statusAt.y);
    await type('-g');
    await press('Enter');
    const g2 = await untilMembers((m) => m?.pressed === 'false');
    check('대화문 피커 빈 곳을 누른 뒤에도 -g + Enter', g2?.pressed === 'false', `${g1?.pressed} → ${g2?.pressed}`);

    await press('Escape');
    await untilSay();
    const s1 = await editorState();
    check('멤버 피커 Esc → 대사 칸 (화자 없이도 쓸 수 있다)', !(await members()) && s1.open && s1.focus === 'say', s1.focus);
    await press('F3');
    await untilMembers((m) => m?.focus === 'search');
    await type('페코라');
    await untilMembers((m) => m?.query === '페코라');
    await press('Enter');
    const r1 = await untilRows((r) => r[0].name.includes('페코라'));
    await untilSay();
    check('첫 고르기 → 줄의 화자, 대사 칸으로', !(await members()) && r1[0].name.includes('페코라') && (await editorState()).focus === 'say', rowNames(r1));
    await type('첫 줄');
    await press('Enter');
    const r2 = await untilRows((r) => r.length === 2);
    await twoFrames(page);
    check('화자가 하나면 새 줄도 같은 화자 (창은 열지 않는다)', r2.length === 2 && r2[1].name === r2[0].name && !(await members()) && !(await menu()), rowNames(r2));
    await press('Tab');
    const noCycle = await untilEditor((e) => e.hint.includes('바꿀 화자가 없습니다'));
    check('바꿀 화자가 없으면 Tab에 안내', noCycle.hint.includes('바꿀 화자가 없습니다'), noCycle.hint);

    await press('F3');
    const mn = await untilMenu((m) => m?.title === '이 대화의 화자');
    check('화자 목록: 제목·번호·추가 항목', mn?.title === '이 대화의 화자' && mn.keys === '1+0' && mn.labels.slice(1).join(',') === '멤버 추가…,기타 화자 추가…', JSON.stringify(mn));
    await press('+');
    const m1 = await untilMembers((m) => m?.strip === 1 && m.focus === 'search');
    let m2 = m1;
    for (const [i, name] of ['마린', '후레아'].entries()) {
      await type(name);
      await untilMembers((m) => m?.query === name);
      await press('Enter', 'Shift');
      m2 = await untilMembers((m) => m?.strip === i + 2 && m.query === '');
    }
    check(
      '+ → 멤버 피커 (띠에 화자, 기타 추가 버튼 없음), Shift+Enter로 여럿 더하기 (피커는 남고 줄의 화자는 그대로)',
      m1?.strip === 1 && !m1.addOther && m2?.strip === 3 && m2.query === '' && rowNames(await dialogueRows()) === rowNames(r2),
      `${m1?.strip} ${m1?.addOther} ${m2?.strip} ${m2?.query}`,
    );
    await press('Escape');
    const mn2 = await untilMenu((m) => m?.labels.length === 5 && m.labels[m.focus] === '멤버 추가…');
    check('메뉴에서 연 피커의 Esc → 목록의 멤버 추가…', mn2?.labels.length === 5 && mn2.labels[mn2.focus] === '멤버 추가…', JSON.stringify(mn2));
    await page.evaluate(() => document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.menu-item[data-index="2"]').focus());
    await press('Delete');
    const mn3 = await untilMenu((m) => m?.labels.length === 4 && m.focus === 1);
    check('안 쓴 화자 Delete로 빼기 (이웃 항목에 포커스)', mn3?.labels.length === 4 && mn3.focus === 1, JSON.stringify(mn3));

    // 기타 화자 창
    await press('0');
    const o0 = await untilOther((o) => o?.secs[0] === '프리셋' && o.items.some((x) => x.includes('노우사기')) && o.focus === 'search', LOAD_TIMEOUT);
    check(
      '0 → 기타 화자 창 (프리셋·리스너, 아이콘 없음)',
      o0?.title === '기타 화자 추가' && o0.secs[0] === '프리셋' && o0.items.some((o) => o.includes('노우사기')) && !o0.items.some((o) => o.includes('기본 아이콘')) && !o0.hasIcon && o0.focus === 'search',
      `${o0?.title} ${o0?.secs.slice(0, 3).join(',')} ${o0?.focus}`,
    );
    await press('Enter');
    const empty = await untilOther((o) => o?.status.includes('이름을 쓰거나'));
    check('빈 이름 Enter → 경고', !!empty?.status.includes('이름을 쓰거나'), empty?.status);
    await type('🍕 김부장');
    const o1 = await untilOther((o) => o?.note.includes('김부장’') && o.items.length === o0?.items.length);
    check('맞는 후보가 없으면 모두 보이고 안내', !!o1?.note.includes('아이콘만') && o1.items.length === o0?.items.length, `${o1?.note} ${o1?.items.length}`);
    const pizza = await twemojiPaths('🍕');
    await press('Enter');
    const isPizza = (row) => row.emoji === '🍕' || (!!pizza && row.paths === pizza);
    const r3 = await until(dialogueRows, (r) => r[1].name === '김부장' && isPizza(r[1]), LOAD_TIMEOUT);
    await untilSay();
    check(
      '친 이름 그대로 기타 화자, 이름 앞 이모지는 아이콘',
      !(await other()) && r3[1].other && r3[1].name === '김부장' && isPizza(r3[1]),
      `${rowNames(r3)} ${r3[1].emoji || r3[1].paths.slice(0, 40)}`,
    );

    await press('F3');
    await untilMenu((m) => m);
    await press('0');
    const all = await untilOther((o) => o?.focus === 'search');
    await type('페코라');
    await untilOther((o) => o?.query === '페코라' && o.items.length < all?.items.length);
    await press('ArrowDown');
    await press('Enter');
    const r6 = await untilRows((r) => r[1].name !== '김부장');
    await untilSay();
    const fan = r6[1].name;
    check('멤버 이름으로 리스너를 찾아 고른다', r6[1].other && !!fan && !fan.includes('페코라') && fan !== '김부장', fan);

    await press('Enter');
    await untilRows((r) => r.length === 3);
    const third = (await dialogueRows())[2].name;
    await press('Tab', 'Shift');
    const r8 = await untilRows((r) => r[2]?.name === fan);
    check('Shift+Tab → 이전 화자 (기타 화자)', r8[2]?.other && r8[2].name === fan, r8[2]?.name);

    /** n번째(0부터) 줄의 대사 칸에 포커스가 올 때까지 */
    const untilRowFocus = (n) =>
      until(
        () =>
          page.evaluate(() => {
            const r = document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot;
            return [...r.querySelectorAll('.say')].indexOf(r.activeElement);
          }),
        (i) => i === n,
      );
    await press('Tab');
    const cycled = await untilRows((r) => r[2]?.name === third);
    const stay = await untilRowFocus(2);
    check('Tab → 다음 화자, 포커스는 같은 줄', third !== fan && cycled[2]?.name === third && stay === 2, `${cycled[2]?.name} ${stay}`);
    await press('Tab', 'Shift');
    await untilRows((r) => r[2]?.name === fan);
    await press('ArrowLeft', 'Shift');
    await twoFrames(page);
    const kept = (await dialogueRows())[2].name;
    check('Shift+←는 화자를 바꾸지 않는다', kept === fan, kept);
    await press('ArrowUp');
    await untilRowFocus(1);
    await press('F2');
    const f0 = await untilOther((o) => o?.title === '기타 화자 고치기' && o.query === fan && o.focus === 'search');
    check('기타 화자 줄 F2 → 고치기 (두 줄 모두 바꾸기)', f0?.title === '기타 화자 고치기' && f0.all === '같은 화자 2줄 모두 바꾸기:true' && f0.query === fan, `${f0?.title} ${f0?.all} ${f0?.query}`);
    await selectAll();
    await type('찐팬');
    await untilOther((o) => o?.query === '찐팬');
    await press('Enter');
    const r9 = await untilRows((r) => r[1].name === '찐팬' && r[2].name === '찐팬');
    await untilSay();
    check('모두 바꾸기 → 두 줄이 바뀐다', r9[1].name === '찐팬' && r9[2].name === '찐팬', rowNames(r9));
    await press('F2');
    await untilOther((o) => o?.focus === 'search');
    await press('Tab'); // 정하기
    await press('Tab'); // 체크박스
    await press(' ');
    const f1 = await untilOther((o) => o?.all.endsWith(':false'));
    await press('Tab', 'Shift');
    await press('Tab', 'Shift');
    await untilOther((o) => o?.focus === 'search');
    await selectAll();
    await type('구독자');
    await untilOther((o) => o?.query === '구독자');
    await press('Enter');
    const r10 = await untilRows((r) => r[1].name === '구독자');
    await untilSay();
    check(
      '체크박스는 Space로 한 번 바뀌고, 그 줄만 바꾼다',
      !!f1?.all.endsWith(':false') && r10[1].name === '구독자' && r10[2].name === '찐팬',
      `${f1?.all} ${f1?.focus} ${rowNames(r10)}`,
    );

    // 사진 (올리지 않는다: 이 대화문은 넣지 않고 버린다)
    await press('F2');
    await untilOther((o) => o?.focus === 'search');
    const png = join(tmpdir(), 'hololive-command-test.png');
    writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
    const iconAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-emoji-picker"]').shadowRoot.querySelector('.o-icon').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const choosing = page.waitForFileChooser({ timeout: 5000 });
    // 파일 창 가로채기가 페이지에 닿기 전에 누르면 실제 파일 창이 열린다. 페이지를 한 번 거친 뒤 누른다
    await twoFrames(page);
    await page.mouse.click(iconAt.x, iconAt.y);
    const chooser = await choosing;
    await chooser.accept([png]);
    const cropped = await untilEditor((e) => e.crop);
    check('사진을 고르면 자르기 창 (기타 화자 창은 남는다)', cropped.crop && !!(await other()));
    const okAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.crop-ok').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(okAt.x, okAt.y);
    const p1 = await untilOther((o) => o?.photo && o.focus === 'search');
    check('자른 뒤 사진 아이콘, 이름·체크 유지, 이름 칸에 포커스', p1?.photo && p1.query === '구독자' && p1.focus === 'search', `${p1?.photo} ${p1?.query} ${p1?.focus}`);
    await press('Escape'); // 기타 화자 창
    await untilSay();
    await press('Escape');
    await untilEditor((e) => e.hint.includes('한 번 더'));
    await press('Escape');
    const closed = await untilEditor((e) => !e.open);
    check('고친 것이 있으면 Esc 두 번에 닫는다', !closed.open);

    // 화자 없이 넣기 → 막고 고르게 한다. 기타 화자로만 쓴 대화문을 넣는다
    await clearBody(page);
    await type('/d');
    await untilNamed('/d');
    await press('Enter');
    await untilMembers((m) => m?.focus === 'search');
    await press('Escape');
    await untilSay();
    await type('첫 줄');
    await untilRows((r) => r[0]?.text === '첫 줄');
    await press('Enter', 'Control');
    const w = await untilMembers((m) => m?.status.includes('화자를 골라야') && m.focus === 'search');
    await twoFrames(page);
    check('화자 없는 줄은 넣지 않고 고르게 한다', (await editorState()).open && !!w?.status.includes('화자를 골라야') && !(await bodyHtml(page)).includes('<table'), w?.status);
    await press('Tab'); // 기타 화자 추가…
    await untilMembers((m) => m?.focus === 'add-other');
    await press('Enter');
    const added = await untilOther((o) => o?.focus === 'search');
    check('멤버 피커의 기타 화자 추가…', !!added && !(await members()));
    await type('매니저');
    await untilOther((o) => o?.query === '매니저');
    await press('Enter');
    await untilRows((r) => r[0].name === '매니저');
    await untilSay();
    await press('Enter');
    await untilRows((r) => r.length === 2);
    await untilRowFocus(1);
    await type('둘째 줄');
    await untilRows((r) => r[1]?.text === '둘째 줄');
    await press('Enter', 'Control');
    const inserted = await until(
      () => page.$eval('.fr-element', (e) => ({ rows: e.querySelectorAll('table tr').length, text: e.textContent ?? '' })),
      (x) => x.rows === 2,
    );
    check(
      '기타 화자로만 쓴 대화문을 넣는다 (이름이 같은 프리셋의 이모지)',
      inserted.rows === 2 && inserted.text.includes('매니저') && inserted.text.includes('둘째 줄') && !inserted.text.includes('👤'),
      `${inserted.rows} ${inserted.text.slice(0, 60)}`,
    );
    // 넣은 대화문의 대사 안에서 /d → 고치기
    await untilEditor((e) => !e.open);
    await page.evaluate(() => {
      const bubble = document.querySelector('.fr-element table tr td:last-child span:last-child');
      /** @type {HTMLElement} */ (document.querySelector('.fr-element')).focus();
      const range = document.createRange();
      range.selectNodeContents(bubble);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await type(' /d');
    await untilNamed('/d');
    await press('Enter');
    const s2 = await untilEditor((e) => e.open && e.title === '대화문 고치기' && e.focus === 'say');
    const r12 = await untilRows((r) => r.length === 2);
    await twoFrames(page);
    const noPicker = !(await members());
    await press('F3');
    const mn4 = await untilMenu((m) => m?.labels.length === 3);
    check(
      '대화문 안 /d → 고치기 (피커 없이), 화자 목록은 대화문의 화자',
      s2.open && s2.title === '대화문 고치기' && r12.length === 2 && r12.every((r) => r.other && r.name === '매니저') && noPicker && mn4?.labels[0] === '매니저' && mn4.labels.length === 3,
      `${s2.title} ${rowNames(r12)} ${JSON.stringify(mn4?.labels)}`,
    );
    await press('Escape');
    await untilSay();
    await press('Escape');
    const closed2 = await untilEditor((e) => !e.open);
    check('고치지 않았으면 Esc 한 번에 닫는다', !closed2.open);
    await clearBody(page);

    const errs = logs.filter((l) => /오류|error/i.test(l));
    check('스크립트 오류 로그 없음', errs.length === 0, errs.join(' / '));
  } finally {
    // 쓴 본문을 비우고(임시 저장에 남지 않게) 바꾼 설정을 기본값으로 돌린다
    try {
      await page.$eval('.fr-element', (e) => (e.innerHTML = '<p><br></p>'));
      await resetSettings(page);
    } catch {}
    await releasePage(browser, page);
  }
});
console.log(`${fails ? `실패 ${fails}` : '모두 통과'} (${((Date.now() - startedAt) / 1000).toFixed(1)}초)`);
process.exitCode = fails ? 1 : 0;
