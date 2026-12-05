// 홀로라이브 커맨드의 기능을 실제 페이지에서 테스트한다. 아카커맨드(tools/siblings.local.json에 적은 다른 저장소)와 함께 띄워 둔다.
//   node tools/browser/command-check.mjs [--firefox]
// 이 저장소가 책임지는 것만 본다: 명령어의 결과(팔레트 /cc·/tw, 본문 /e·/tw·/cc·/d), 세부 설정을 실행할 때마다 읽는지, 공통 설정 동작 버튼.
// 팔레트·설정 화면·켜기/끄기·안내 배너·연결 순서는 아카커맨드가 테스트하고, 등록 정보(이름·title·쓸 수 있는 곳)는 src/main.test.js가 본다.
// 테스트용 개발 서버(`pnpm dev:test`)의 스크립트를 설치(`browser:install`)해 두고 쓴다. 테스트 채널은 아카라이브 메인 페이지에서 처음 보이는 채널이다.
// 사이트에 남는 동작은 하지 않는다 (글·댓글 등록 없음, 쓴 본문은 비운다. withBrowser가 쓰기 요청도 막는다).
// 브라우저는 닫지 않는다. 닫을지는 턴이 끝날 때 정한다.
import { devPorts, findTestChannel, handleDialogs, ignoreBrokenPipe, openPage, pickBrowser, releasePage, scriptLogPrefix } from './profiles.mjs';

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

/** 열린 설정 화면의 상세·알림 글자 (닫혀 있으면 null) */
const readSettings = (page) =>
  page.evaluate(() => {
    const h = document.querySelector('[data-arca-command="settings-panel"]');
    if (!h?.shadowRoot || h.shadowRoot.querySelector('.dialog')?.closest('[hidden]')) return null;
    const root = h.shadowRoot;
    return {
      detail: root.querySelector('.detail')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      note: root.querySelector('.note')?.textContent?.trim() ?? '',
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
/** 열린 설정 화면에서 누른다 @param {string} selector */
const clickSettings = (page, selector) =>
  page.evaluate((sel) => /** @type {HTMLElement | null} */ (document.querySelector('[data-arca-command="settings-panel"]')?.shadowRoot?.querySelector(sel))?.click(), selector);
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

/** 모두 기본값으로 (테스트 앞뒤로 설정을 비워 둔다. 설정 화면이 열려 있지 않으면 열고 닫는다) */
async function resetSettings(page) {
  if (!(await readSettings(page))) await openSettings(page, ME.id);
  await clickSettings(page, '.reset-all');
  await sleep(500);
  await closeSettings(page);
}

await withBrowser(async (browser) => {
  const finder = await openPage(browser);
  const LIST = await findTestChannel(finder);
  console.log(`테스트 채널: ${LIST}`);
  await releasePage(browser, finder);

  const page = await openPage(browser);
  handleDialogs(page);
  const logs = collectLogs(page);
  try {
    // --- 글 목록: 명령어 팔레트
    await page.goto(LIST, { waitUntil: 'domcontentloaded' });
    // 두 스크립트가 연결되고 멤버 목록을 받을 때까지 (개발 서버라 처음에는 늦을 수 있다)
    await sleep(6000);
    const names = await paletteNames(page);
    check('명령어 팔레트: 홀로라이브 커맨드의 명령어', ['/cc', '/tw', '/yt'].every((n) => names.includes(n)), names.join(' '));

    await paletteRun(page, 'cc 1000');
    const toast = await hostText(page, 'toast');
    check('팔레트 /cc 1000 → 환율 알림', !!toast && /엔|원|¥|₩/.test(toast), toast);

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
    if (!(await page.$('.fr-element'))) {
      check('글쓰기 화면 본문 에디터', false, page.url());
      return;
    }
    await resetSettings(page);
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
    check('본문 /e + Enter → 기수·유닛 그리드', e2.layout === 'grid' && e2.items.length > 10, `${e2.layout} ${e2.items.length}`);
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
    await page.keyboard.press('Escape');
    await sleep(300);

    // 세부 설정은 등록할 때가 아니라 실행할 때마다 읽는다: 바꾸면 다시 등록하지 않아도 바로 반영
    const before = await insertTwitter(page);
    check('/tw 후보를 고르면 본문에 링크 (기본 x.com)', before.startsWith('https://x.com/'), before);
    await openSettings(page, ME.id);
    await selectItem(page, '트위터 링크');
    await setSelectOption(page, 'domain', 'twitter.com');
    await sleep(600);
    await closeSettings(page);
    await page.click('.fr-element');
    const after = await insertTwitter(page);
    check('세부 설정 링크 주소 twitter.com → 넣은 링크에 반영', after.startsWith('https://twitter.com/'), after);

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
    // 멤버 피커의 졸업 멤버 포함 버튼: 검색창에 -g + Enter로 켜면 버튼이 눌리고 검색어는 비워지며 후보가 늘어난다 (졸업 멤버가 있을 때)
    const dialoguePicker = () =>
      page.evaluate(() => {
        const p = document.querySelector('[data-arca-command="dialogue-picker"]')?.shadowRoot?.querySelector('.picker');
        if (!p || p.hidden) return null;
        const t = p.querySelector('.toggle');
        return { items: p.querySelectorAll('[role="option"]').length, pressed: t?.getAttribute('aria-pressed'), text: t?.title ?? '', query: p.querySelector('.search').value, chip: p.querySelector('.flags .flag')?.className ?? '' };
      });
    const g0 = await dialoguePicker();
    await page.keyboard.type('-g');
    await page.keyboard.press('Enter');
    await sleep(400);
    const g1 = await dialoguePicker();
    check(
      '대화문 피커 -g + Enter → 졸업 멤버 포함',
      g0?.pressed === 'false' && g0.chip === 'flag' && g1?.pressed === 'true' && g1.chip === 'flag on' && g1.query === '' && g1.items >= g0.items,
      `${g0?.text} ${g0?.items} → ${g1?.pressed} ${g1?.chip} ${g1?.items}`,
    );
    // 피커의 빈 곳(상태 표시줄)을 눌러도 검색창 포커스가 남아 -g + Enter가 다시 듣는다
    const statusAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-picker"]').shadowRoot.querySelector('.status').getBoundingClientRect();
      return { x: r.x + r.width - 4, y: r.y + r.height / 2 };
    });
    await page.mouse.click(statusAt.x, statusAt.y);
    await sleep(300);
    await page.keyboard.type('-g');
    await page.keyboard.press('Enter');
    await sleep(400);
    const g2 = await dialoguePicker();
    check('대화문 피커 빈 곳을 누른 뒤에도 -g + Enter', g2?.pressed === 'false', `${g1?.pressed} → ${g2?.pressed}`);

    // 2단계의 기타 화자: 줄의 화자 목록(F3) → 0(직접 입력)이면 리스너 피커가 바로 뜬다 → 이모지를 넣어 고르고 → 이름 칸에서 이름 + Enter
    const dialogueRows = () =>
      page.evaluate(() =>
        Array.from(document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelectorAll('.row'), (row) => ({
          other: row.querySelector('.who').classList.contains('other'),
          name: row.querySelector('button.name').textContent,
          glyph: row.querySelector('.glyph').innerHTML,
        })),
      );
    const editorQuery = (sel) =>
      page.evaluate((s) => {
        const r = document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot;
        return Array.from(r.querySelectorAll(s), (el) => el.textContent.trim());
      }, sel);
    for (const name of ['페코라', '마린']) {
      await page.keyboard.type(name);
      await sleep(400);
      await page.keyboard.press('Enter');
      await sleep(400);
    }
    await page.keyboard.press('Escape'); // 피커 닫기
    await sleep(300);
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter'); // 대사 쓰기로
    await page.keyboard.up('Control');
    await sleep(500);
    await page.keyboard.type('첫 줄');
    await page.keyboard.press('Enter');
    await sleep(300);
    await page.keyboard.press('F3');
    await sleep(300);
    const menuTitles = await editorQuery('.menu .menu-title');
    check('화자 목록: 멤버·기타 구역', menuTitles.join(',') === '멤버,기타', menuTitles.join(','));
    await page.keyboard.press('0');
    await sleep(800);
    const defaultGlyph = await page.evaluate(() => document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.other-emoji')?.innerHTML ?? '');
    const emojiPicker = () =>
      page.evaluate(() => {
        const p = document.querySelector('[data-arca-command="dialogue-emoji-picker"]')?.shadowRoot?.querySelector('.picker');
        return p && !p.hidden ? Array.from(p.querySelectorAll('[role="option"]'), (o) => o.textContent.trim()) : null;
      });
    const ep0 = await emojiPicker();
    check('직접 입력 → 리스너 피커가 바로 뜬다 (칸 이름은 리스너)', !!ep0 && ep0.length > 10 && ep0.some((o) => o.includes('기본 아이콘')) && ep0.some((o) => o.includes('노우사기')) && !ep0.some((o) => o.includes('우사다 페코라')), `${ep0?.length} ${ep0?.slice(0, 3).join(' | ')}`);
    const secs = await page.evaluate(() =>
      Array.from(document.querySelector('[data-arca-command="dialogue-emoji-picker"]').shadowRoot.querySelectorAll('.picker .sec'), (e) => e.textContent.trim()),
    );
    check('리스너 피커 맨 위는 프리셋 묶음 (시트 emoji presets)', secs[0] === '프리셋' && ep0.some((o) => o.includes('나레이션')), secs.slice(0, 3).join(','));
    await page.keyboard.type('🐰');
    await sleep(400);
    const ep1 = await emojiPicker();
    check('이모지 피커에 이모지를 넣으면 그 이모지 쓰기', ep1?.length === 1 && ep1[0].includes('이 이모지 쓰기'), ep1?.join(' | '));
    await page.keyboard.press('Enter');
    await sleep(400);
    await page.keyboard.type('매니저');
    await page.keyboard.press('Enter');
    await sleep(800);
    const r1 = await dialogueRows();
    check(
      '직접 입력 → 그 줄만 기타 화자 (이모지 바뀜)',
      r1.length === 2 && !r1[0].other && r1[1].other && r1[1].name === '매니저' && !!r1[1].glyph && r1[1].glyph !== defaultGlyph,
      JSON.stringify(r1.map((r) => [r.other, r.name])),
    );
    await page.keyboard.down('Shift');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.up('Shift');
    await sleep(300);
    const r2 = await dialogueRows();
    check('기타 화자 줄의 Shift+→는 화자를 바꾸지 않는다', r2[1].other && r2[1].name === '매니저', r2[1].name);
    await page.keyboard.press('Enter');
    await sleep(300);
    const r3 = await dialogueRows();
    check('기타 화자 줄 아래 새 줄은 위 멤버 줄의 다음 차례', r3.length === 3 && !r3[2].other && r3[2].name.includes('마린'), r3.map((r) => r.name).join(','));
    await page.keyboard.press('ArrowUp');
    await sleep(200);
    await page.keyboard.press('F2');
    await sleep(300);
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type('스태프');
    await page.keyboard.press('Enter');
    await sleep(400);
    const r4 = await dialogueRows();
    check('기타 화자 줄 F2 → 이름 고치기', r4[1].other && r4[1].name === '스태프' && r4[1].glyph === r1[1].glyph, r4[1].name);
    await page.keyboard.press('F3');
    await sleep(300);
    const others = await editorQuery('.menu .menu-item[data-kind="other"] .label');
    check('화자 목록의 기타 구역에 쓴 기타 화자', others.join(',') === '스태프', others.join(','));
    await page.keyboard.press('Escape');
    await sleep(300);
    // 리스너 프리셋: 직접 입력의 리스너 피커에서 멤버 이름으로 찾아 고르면 이름 칸이 그 리스너 이름으로 채워진다 (시트 `리스너` 열)
    await page.keyboard.press('F3');
    await sleep(300);
    await page.keyboard.press('0');
    await sleep(800);
    await page.keyboard.type('페코라');
    await sleep(400);
    await page.keyboard.press('Enter');
    await sleep(400);
    const presetName = await page.evaluate(() => document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.other-name')?.value ?? '');
    const nameFocused = await page.evaluate(() => document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.activeElement?.className ?? '');
    check('리스너를 고르면 리스너 이름을 채우고 이름 칸으로', !!presetName && !presetName.includes('페코라') && nameFocused === 'other-name', `${presetName} (${nameFocused})`);
    await page.keyboard.press('Enter');
    await sleep(500);
    const r5 = await dialogueRows();
    const last = r5.find((r, i) => i > 0 && r.other && r.name === presetName);
    check('리스너 프리셋 → 그 줄의 기타 화자', !!last, JSON.stringify(r5.map((r) => [r.other, r.name])));
    // 프리셋: 별명(해설)으로 찾아 고르면 프리셋 이름(나레이션)을 채운다
    await page.keyboard.press('F3');
    await sleep(300);
    await page.keyboard.press('0');
    await sleep(800);
    await page.keyboard.type('해설');
    await sleep(400);
    await page.keyboard.press('Enter');
    await sleep(400);
    const presetPicked = await page.evaluate(() => document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.other-name')?.value ?? '');
    check('프리셋을 별명으로 찾아 고르면 프리셋 이름을 채운다', presetPicked === '나레이션', presetPicked);
    await page.keyboard.press('Enter');
    await sleep(500);
    // 넣지 않고 버린다 (프로필 사진 올리기는 사이트 쓰기라 하지 않는다)
    await page.keyboard.press('Escape');
    await sleep(300);
    await page.keyboard.press('Escape');
    await sleep(400);

    // 멤버 없이: 1단계에서 아무도 고르지 않고 다음 → 첫 줄의 직접 입력(리스너 피커)부터 → 기타 화자로만 써서 넣는다
    await clearBody(page);
    await page.keyboard.type('/d');
    await sleep(800);
    await page.keyboard.press('Enter');
    await sleep(1500);
    await page.keyboard.press('Escape'); // 피커 닫기
    await sleep(300);
    const nextOn = await page.evaluate(() => !document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.next').disabled);
    check('멤버 없이도 다음 버튼이 켜져 있다', nextOn);
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await sleep(800);
    const noMemberTitles = await editorQuery('.menu .menu-title');
    const ep2 = await emojiPicker();
    check('멤버 없이 대사 쓰기 → 첫 줄의 직접 입력이 바로 열린다 (기타 구역만)', noMemberTitles.join(',') === '기타' && !!ep2, `${noMemberTitles.join(',')} ${ep2?.length}`);
    await page.keyboard.type('🐰');
    await sleep(400);
    await page.keyboard.press('Enter');
    await sleep(400);
    await page.keyboard.type('매니저');
    await page.keyboard.press('Enter');
    await sleep(500);
    await page.keyboard.type('첫 줄');
    await page.keyboard.press('Enter');
    await sleep(300);
    await page.keyboard.type('둘째 줄');
    const r6 = await dialogueRows();
    check('멤버 없이: 새 줄은 윗줄의 기타 화자 그대로', r6.length === 2 && r6.every((r) => r.other && r.name === '매니저'), JSON.stringify(r6.map((r) => [r.other, r.name])));
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await sleep(800);
    const inserted = await page.$eval('.fr-element', (e) => ({ rows: e.querySelectorAll('table tr').length, text: e.textContent ?? '' }));
    check('멤버 없이 쓴 대화문을 넣는다', inserted.rows >= 2 && inserted.text.includes('매니저') && inserted.text.includes('둘째 줄'), `${inserted.rows} ${inserted.text.slice(0, 60)}`);
    await clearBody(page);

    // --- 공통 설정의 동작 버튼
    await openSettings(page, ME.id);
    await selectItem(page, '공통 설정');
    await clickSettings(page, 'button.action[data-scope="common"][data-action="refresh"]');
    let refreshed = '';
    for (let i = 0; i < 20 && !/새로 받았습니다|실패|오류/.test(refreshed); i++) {
      await sleep(500);
      const r = await readSettings(page);
      refreshed = `${r?.note ?? ''} ${r?.detail ?? ''}`;
    }
    check('공통 설정: 멤버 목록 새로 받기 → 결과 안내', /멤버 목록을 새로 받았습니다 \(\d+명\)/.test(refreshed), refreshed.slice(-120));
    await closeSettings(page);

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
console.log(fails ? `실패 ${fails}` : '모두 통과');
process.exitCode = fails ? 1 : 0;
