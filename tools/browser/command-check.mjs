// 홀로라이브 커맨드의 기능을 실제 페이지에서 테스트한다. 아카커맨드(tools/siblings.local.json에 적은 다른 저장소)와 함께 띄워 둔다.
//   node tools/browser/command-check.mjs [--firefox]
// 이 저장소가 책임지는 것만 본다: 명령어의 결과(팔레트 /cc·/tw, 본문 /e·/tw·/cc·/d), 세부 설정을 실행할 때마다 읽는지, 공통 설정 동작 버튼.
// 팔레트·설정 화면·켜기/끄기·안내 배너·연결 순서는 아카커맨드가 테스트하고, 등록 정보(이름·title·쓸 수 있는 곳)는 src/main.test.js가 본다.
// 테스트용 개발 서버(`pnpm dev:test`)의 스크립트를 설치(`browser:install`)해 두고 쓴다. 테스트 채널은 아카라이브 메인 페이지에서 처음 보이는 채널이다.
// 사이트에 남는 동작은 하지 않는다 (글·댓글 등록 없음, 쓴 본문은 비운다. withBrowser가 쓰기 요청도 막는다).
// 브라우저는 닫지 않는다. 닫을지는 턴이 끝날 때 정한다.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

    /** 대화문 에디터의 줄 (none: 화자가 없는 줄) */
    const dialogueRows = () =>
      page.evaluate(() =>
        Array.from(document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelectorAll('.row'), (row) => ({
          other: row.querySelector('.who').classList.contains('other'),
          none: row.querySelector('.who').classList.contains('none'),
          name: row.querySelector('button.name').textContent,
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
    const press = async (key, mod, wait = 300) => {
      if (mod) await page.keyboard.down(mod);
      await page.keyboard.press(key);
      if (mod) await page.keyboard.up(mod);
      await sleep(wait);
    };
    const type = async (text, wait = 400) => {
      await page.keyboard.type(text);
      await sleep(wait);
    };
    const selectAll = () => press('a', 'Control', 100);

    const s0 = await editorState();
    const m0 = await members();
    const r0 = await dialogueRows();
    check(
      '본문 /d → 화자 없는 한 줄과 멤버 피커',
      s0.open && s0.title === '대화문 만들기' && r0.length === 1 && r0[0].none && r0[0].name === '화자 고르기' && m0?.items.length > 10 && m0.addOther,
      `${s0.title} ${JSON.stringify(r0)} ${m0?.items.length}`,
    );
    // 멤버 피커의 졸업 멤버 포함 버튼: 검색창에 -g + Enter로 켜면 버튼이 눌리고 검색어는 비워지며 후보가 늘어난다 (졸업 멤버가 있을 때)
    await type('-g', 100);
    await press('Enter', null, 400);
    const g1 = await members();
    check(
      '대화문 피커 -g + Enter → 졸업 멤버 포함',
      m0.pressed === 'false' && m0.chip === 'flag' && g1?.pressed === 'true' && g1.chip === 'flag on' && g1.query === '' && g1.items.length >= m0.items.length,
      `${m0.items.length} → ${g1?.pressed} ${g1?.chip} ${g1?.items.length}`,
    );
    // 피커의 빈 곳(상태 표시줄)을 눌러도 검색창 포커스가 남아 -g + Enter가 다시 듣는다
    const statusAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-picker"]').shadowRoot.querySelector('.status').getBoundingClientRect();
      return { x: r.x + r.width - 4, y: r.y + r.height / 2 };
    });
    await page.mouse.click(statusAt.x, statusAt.y);
    await sleep(300);
    await type('-g', 100);
    await press('Enter', null, 400);
    const g2 = await members();
    check('대화문 피커 빈 곳을 누른 뒤에도 -g + Enter', g2?.pressed === 'false', `${g1?.pressed} → ${g2?.pressed}`);

    await press('Escape');
    const s1 = await editorState();
    check('멤버 피커 Esc → 대사 칸 (화자 없이도 쓸 수 있다)', !(await members()) && s1.open && s1.focus === 'say', s1.focus);
    await press('F3', null, 500);
    check('화자가 없을 때 F3 → 멤버 피커', !!(await members()) && !(await menu()));
    await type('페코라');
    await press('Enter');
    const r1 = await dialogueRows();
    check('첫 고르기 → 줄의 화자, 대사 칸으로', !(await members()) && r1[0].name.includes('페코라') && (await editorState()).focus === 'say', rowNames(r1));
    await type('첫 줄', 100);
    await press('Enter');
    const r2 = await dialogueRows();
    check('화자가 하나면 새 줄도 같은 화자 (창은 열지 않는다)', r2.length === 2 && r2[1].name === r2[0].name && !(await members()) && !(await menu()), rowNames(r2));
    await press('ArrowRight', 'Shift');
    check('바꿀 화자가 없으면 Shift+→에 안내', (await editorState()).hint.includes('바꿀 화자가 없습니다'), (await editorState()).hint);

    await press('F3');
    const mn = await menu();
    check('화자 목록: 제목·번호·추가 항목', mn?.title === '이 대화의 화자' && mn.keys === '1+0' && mn.labels.slice(1).join(',') === '멤버 추가…,기타 화자 추가…', JSON.stringify(mn));
    await press('+', null, 600);
    const m1 = await members();
    check('+ → 멤버 피커 (띠에 화자, 기타 추가 버튼 없음)', m1?.strip === 1 && !m1.addOther, `${m1?.strip} ${m1?.addOther}`);
    for (const name of ['마린', '후레아']) {
      await type(name);
      await press('Enter', 'Shift', 400);
    }
    const m2 = await members();
    check('Shift+Enter로 여럿 더하기 (피커는 남고 줄의 화자는 그대로)', m2?.strip === 3 && m2.query === '' && rowNames(await dialogueRows()) === rowNames(r2), `${m2?.strip} ${m2?.query}`);
    await press('Escape', null, 500);
    const mn2 = await menu();
    check('메뉴에서 연 피커의 Esc → 목록의 멤버 추가…', mn2?.labels.length === 5 && mn2.labels[mn2.focus] === '멤버 추가…', JSON.stringify(mn2));
    await page.evaluate(() => document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.menu-item[data-index="2"]').focus());
    await press('Delete');
    const mn3 = await menu();
    check('안 쓴 화자 Delete로 빼기 (이웃 항목에 포커스)', mn3?.labels.length === 4 && mn3.focus === 1, JSON.stringify(mn3));

    // 기타 화자 창
    await press('0', null, 800);
    const o0 = await other();
    check(
      '0 → 기타 화자 창 (프리셋·리스너, 아이콘 없음)',
      o0?.title === '기타 화자 추가' && o0.secs[0] === '프리셋' && o0.items.some((o) => o.includes('노우사기')) && !o0.items.some((o) => o.includes('기본 아이콘')) && !o0.hasIcon && o0.focus === 'search',
      `${o0?.title} ${o0?.secs.slice(0, 3).join(',')} ${o0?.focus}`,
    );
    await press('Enter');
    check('빈 이름 Enter → 경고', !!(await other())?.status.includes('이름을 쓰거나'), (await other())?.status);
    await type('김부장');
    const o1 = await other();
    check('맞는 후보가 없으면 모두 보이고 안내', !!o1?.note.includes('아이콘만') && o1.items.length === o0.items.length, `${o1?.note} ${o1?.items.length}`);
    await press('Enter', null, 500);
    const r3 = await dialogueRows();
    check('친 이름 그대로 기타 화자', !(await other()) && r3[1].other && r3[1].name === '김부장', rowNames(r3));

    const addOther = async (text, keys = ['Enter']) => {
      await press('F3');
      await press('0', null, 800);
      await type(text);
      for (const key of keys) await press(key);
      await sleep(200);
    };
    await addOther('🍕 피자집');
    const r4 = await dialogueRows();
    check('이름 앞 이모지는 아이콘', r4[1].other && r4[1].name === '피자집', rowNames(r4));
    await addOther('해설', ['ArrowDown', 'Enter']);
    const r5 = await dialogueRows();
    check('프리셋을 별명으로 찾아 고른다', r5[1].name === '나레이션', r5[1].name);
    await addOther('페코라', ['ArrowDown', 'Enter']);
    const r6 = await dialogueRows();
    const fan = r6[1].name;
    check('멤버 이름으로 리스너를 찾아 고른다', r6[1].other && !!fan && !fan.includes('페코라') && fan !== '나레이션', fan);

    await press('Enter');
    const r7 = await dialogueRows();
    check('순환에 기타 화자 포함: 마지막 화자 다음은 첫 화자', r7.length === 3 && r7[2].name === r7[0].name, rowNames(r7));
    await press('ArrowLeft', 'Shift');
    const r8 = await dialogueRows();
    check('Shift+← → 기타 화자', r8[2].other && r8[2].name === fan, r8[2].name);

    await press('ArrowUp');
    await press('F2', null, 600);
    const f0 = await other();
    check('기타 화자 줄 F2 → 고치기 (두 줄 모두 바꾸기)', f0?.title === '기타 화자 고치기' && f0.all === '같은 화자 2줄 모두 바꾸기:true' && f0.query === fan, `${f0?.title} ${f0?.all} ${f0?.query}`);
    await selectAll();
    await type('찐팬');
    await press('Enter', null, 500);
    const r9 = await dialogueRows();
    check('모두 바꾸기 → 두 줄이 바뀐다', r9[1].name === '찐팬' && r9[2].name === '찐팬', rowNames(r9));
    await press('F2', null, 600);
    await press('Tab'); // 정하기
    await press('Tab'); // 체크박스
    await press(' ');
    const f1 = await other();
    check('체크박스는 Space로 한 번 바뀐다', f1?.all.endsWith(':false'), `${f1?.all} ${f1?.focus}`);
    await press('Tab', 'Shift');
    await press('Tab', 'Shift');
    await selectAll();
    await type('구독자');
    await press('Enter', null, 500);
    const r10 = await dialogueRows();
    check('이 줄만 바꾸기', r10[1].name === '구독자' && r10[2].name === '찐팬', rowNames(r10));

    // 사진 (올리지 않는다: 이 대화문은 넣지 않고 버린다)
    await press('F2', null, 600);
    const png = join(tmpdir(), 'hololive-command-test.png');
    writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'));
    const iconAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-emoji-picker"]').shadowRoot.querySelector('.o-icon').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.mouse.click(iconAt.x, iconAt.y)]);
    await chooser.accept([png]);
    await sleep(800);
    check('사진을 고르면 자르기 창 (기타 화자 창은 남는다)', (await editorState()).crop && !!(await other()));
    const okAt = await page.evaluate(() => {
      const r = document.querySelector('[data-arca-command="dialogue-editor"]').shadowRoot.querySelector('.crop-ok').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.click(okAt.x, okAt.y);
    await sleep(800);
    const p1 = await other();
    check('자른 뒤 사진 아이콘, 이름·체크 유지, 이름 칸에 포커스', p1?.photo && p1.query === '구독자' && p1.focus === 'search', `${p1?.photo} ${p1?.query} ${p1?.focus}`);
    await press('Escape'); // 기타 화자 창
    await press('Escape');
    await press('Escape', null, 500);
    check('고친 것이 있으면 Esc 두 번에 닫는다', !(await editorState()).open);

    // 화자 없이 넣기 → 막고 고르게 한다. 기타 화자로만 쓴 대화문을 넣는다
    await clearBody(page);
    await type('/d', 800);
    await press('Enter', null, 1500);
    await press('Escape');
    await type('첫 줄', 100);
    await press('Enter', 'Control', 800);
    const w = await members();
    check('화자 없는 줄은 넣지 않고 고르게 한다', (await editorState()).open && !!w?.status.includes('화자를 골라야') && !(await bodyHtml(page)).includes('<table'), w?.status);
    await press('Tab'); // 기타 화자 추가…
    await press('Enter', null, 800);
    check('멤버 피커의 기타 화자 추가…', !!(await other()) && !(await members()));
    await type('매니저');
    await press('Enter', null, 500);
    await press('Enter');
    await type('둘째 줄', 100);
    const r11 = await dialogueRows();
    check('기타 화자만: 새 줄은 같은 화자', r11.length === 2 && r11.every((r) => r.other && r.name === '매니저'), rowNames(r11));
    await press('Enter', 'Control', 800);
    const inserted = await page.$eval('.fr-element', (e) => ({ rows: e.querySelectorAll('table tr').length, text: e.textContent ?? '' }));
    check(
      '기타 화자로만 쓴 대화문을 넣는다 (이름이 같은 프리셋의 이모지)',
      inserted.rows === 2 && inserted.text.includes('매니저') && inserted.text.includes('둘째 줄') && !inserted.text.includes('👤'),
      `${inserted.rows} ${inserted.text.slice(0, 60)}`,
    );
    // 넣은 대화문의 대사 안에서 /d → 고치기
    await page.evaluate(() => {
      const bubble = document.querySelector('.fr-element table tr td:last-child span:last-child');
      /** @type {HTMLElement} */ (document.querySelector('.fr-element')).focus();
      const range = document.createRange();
      range.selectNodeContents(bubble);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await sleep(300);
    await type(' /d', 800);
    await press('Enter', null, 1200);
    const s2 = await editorState();
    const r12 = await dialogueRows();
    check('대화문 안 /d → 고치기 (피커 없이)', s2.open && s2.title === '대화문 고치기' && r12.length === 2 && r12.every((r) => r.other && r.name === '매니저') && !(await members()), `${s2.title} ${rowNames(r12)}`);
    await press('F3');
    const mn4 = await menu();
    check('다시 고칠 때 화자 목록은 대화문의 화자', mn4?.labels[0] === '매니저' && mn4.labels.length === 3, JSON.stringify(mn4?.labels));
    await press('Escape');
    await press('Escape', null, 500);
    check('고치지 않았으면 Esc 한 번에 닫는다', !(await editorState()).open);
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
