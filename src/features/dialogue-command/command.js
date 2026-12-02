import { log } from '../../platform/log.js';
import { client } from '../../client.js';
import { buildHtml, findAllDialogues, findDialogue, matchMembers, parseDialogue, readPhotos } from './dialogue.js';
import { DialogueEditor } from './editor.js';

/** 명령어 텍스트의 자리 (enter의 ctx.target()) @typedef {import('arca-command-client').CommandTarget} Command */

/**
 * 글쓰기 본문의 `/d` + Enter로 대화문 에디터를 연다. 명령어는 아카커맨드에 등록하고(enter), 에디터 안의 키는 에디터가 받는다.
 * 대화문은 본문 DOM을 직접 고쳐 넣는다(페이지 DOM은 스크립트끼리 함께 본다). 명령어 자리는 enter에서 ctx.target()으로 찾는다.
 * 커서가 이미 넣은 대화문 안에 있으면 그 대화문을 읽어 고친다.
 * 아니면 새로 만들어 그 자리에 넣되, 본문에 대화문이 이미 있으면 새로 만들지 그중 하나를 고칠지 먼저 묻는다.
 * @param {() => import('../members/api.js').IndexedItem[]} getIndex 고를 수 있는 멤버
 * @param {() => import('../members/api.js').Member[]} getMembers 모든 멤버 (다시 고칠 때 대화문의 멤버를 찾는다. 졸업 멤버 포함)
 * @param {AbortSignal} signal
 * @param {{ photos: boolean }} options photos: 멤버 칸에 프로필 사진을 넣는다
 *
 * 프로필 사진: 본문의 대화문에 그 멤버 사진이 이미 있으면 그 주소를 다시 쓴다(서버가 페이지를 열 때 조회 키를 새로 붙여 둔다).
 * 없으면 에디터의 3단계(사진 올리기)에서 멤버마다 한 장씩 올린 뒤, 사진을 넣은 대화문을 넣는다.
 */
export function setupDialogueCommand(getIndex, getMembers, signal, { photos }) {
  /** 멤버 사진 원본 주소 (사진을 쓰지 않거나 없으면 '') @param {string} id */
  const photoOf = (id) => (photos && id ? (getMembers().find((m) => m.id === id)?.photo ?? '') : '');
  /** 에디터를 연 명령어 @type {Command | null} */
  let cmd = null;
  /** 고치는 중인 대화문 @type {HTMLTableElement | null} */
  let editing = null;

  const editor = new DialogueEditor({
    getIndex,
    getMembers,
    photoOf,
    photos,
    // 고치는 대화문도 함께 읽는다 (에디터가 열린 동안 본문은 바뀌지 않는다)
    existingPhotos: () => (photos && cmd ? readPhotos(cmd.field) : new Map()),
    onApply(lines) {
      const c = cmd;
      const table = editing;
      cmd = null;
      editing = null;
      if (!c) return;
      // 대화문 밖에서 친 명령어로 고쳤으면 명령어 텍스트를 지운다 (대화문 안에서 친 것은 열 때 지웠다)
      if (table?.isConnected && !table.contains(c.node)) c.remove();
      if (table?.isConnected) replaceDialogue(table, lines, c.field);
      else insertDialogue(c, lines);
      log(`대화문 ${table ? '고침' : '넣음'}: ${lines.length}줄`);
    },
    onCancel() {
      const c = cmd;
      cmd = null;
      editing = null;
      // 명령어 뒤로 커서를 되돌린다 (고치던 대화문이면 명령어 텍스트는 이미 지웠다)
      c?.caretToEnd();
    },
  });

  client.registerCommand(
    {
      name: 'd',
      places: ['body'],
      description: '대화문 만들기·고치기 (Enter)',
      glyph: '💬',
      usage: 'Enter 대화문 편집기',
      noArgs: true,
      // 명령어 텍스트는 에디터를 닫을 때까지 둔다 (그 자리에 대화문을 넣는다)
      enter(ctx) {
        const found = ctx.target();
        if (found && !editor.isOpen) open(found);
      },
    },
    signal,
  );

  /** @param {Command} found */
  function open(found) {
    const table = findDialogue(found.node, found.field);
    if (table) {
      // 명령어를 친 줄로 에디터의 포커스를 옮긴다
      const tr = found.node.parentElement?.closest('tr');
      const focusIndex = tr ? Array.from(table.rows).indexOf(/** @type {HTMLTableRowElement} */ (tr)) : -1;
      // 대화문 안에서 친 명령어 텍스트는 대사에 섞이지 않게 먼저 지운다
      found.remove();
      cmd = found;
      editing = table;
      editor.open(matchMembers(parseDialogue(table), getMembers()), { editing: true, focusIndex });
      return;
    }
    cmd = found;
    editing = null;
    const tables = findAllDialogues(found.field);
    if (!tables.length) {
      editor.open([], { editing: false });
      return;
    }
    // 본문에 대화문이 이미 있으면 새로 만들지 있는 것을 고칠지 묻는다
    const parsed = tables.map((t) => matchMembers(parseDialogue(t), getMembers()));
    editor.choose(
      parsed.map((lines, i) => describe(lines, tables.length > 1 ? i + 1 : 0)),
      (index) => {
        const table = tables[index];
        if (table?.isConnected) {
          editing = table;
          editor.open(parsed[index], { editing: true });
        } else {
          editor.open([], { editing: false });
        }
      },
    );
  }

  signal.addEventListener('abort', () => editor.destroy(), { once: true });

  return {
    /** 멤버 목록이 새로 들어오면 열려 있는 피커를 다시 맞춘다 */
    refresh: () => editor.refresh(),
  };
}

/**
 * 선택 목록에 보일 대화문 설명
 * @param {import('./dialogue.js').Line[]} lines @param {number} n 몇 번째 대화문인지 (하나뿐이면 0)
 */
function describe(lines, n) {
  const names = [...new Set(lines.map((l) => l.name))];
  const first = lines[0];
  return {
    label: `${n ? `대화문 ${n}` : '있는 대화문'} 고치기 (${lines.length}줄 · ${names.join(', ')})`,
    detail: first ? `${first.name}: ${first.text.replace(/\n/g, ' ')}` : '',
  };
}

/** 표 요소를 만든다 @param {import('./dialogue.js').Line[]} lines */
function createTable(lines) {
  const tpl = document.createElement('template');
  tpl.innerHTML = buildHtml(lines);
  return /** @type {HTMLTableElement} */ (tpl.content.firstElementChild);
}

/**
 * 명령어 자리에 대화문을 넣는다. 표는 문단 안에 들어갈 수 없으므로 명령어가 있던 문단을 그 자리에서 나눈다:
 * 명령어 앞 텍스트는 원래 문단에 남기고(비면 문단을 지운다), 뒤 텍스트는 표 아래 새 문단으로 옮긴다.
 * @param {Command} c @param {import('./dialogue.js').Line[]} lines
 * @returns {HTMLTableElement} 넣은 표
 */
function insertDialogue(c, lines) {
  const root = c.field;
  client.saveUndo();
  root.focus();
  c.remove();
  const sel = getSelection();
  /** @type {Range} */
  let range;
  if (sel?.rangeCount && root.contains(sel.getRangeAt(0).startContainer)) {
    range = sel.getRangeAt(0);
  } else {
    range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
  }
  const table = createTable(lines);
  const start = range.startContainer;
  const startEl = start.nodeType === Node.ELEMENT_NODE ? /** @type {Element} */ (start) : start.parentElement;
  const block = startEl?.closest('p, div, li, h1, h2, h3, h4, h5, h6, blockquote');
  const after = document.createElement('p');
  if (block && block !== root && root.contains(block)) {
    const rest = document.createRange();
    rest.setStart(range.startContainer, range.startOffset);
    rest.setEnd(block, block.childNodes.length);
    after.append(rest.extractContents());
    block.after(table);
    if (isEmptyBlock(block)) block.remove();
  } else {
    range.insertNode(table);
  }
  if (isEmptyBlock(after)) after.replaceChildren(document.createElement('br'));
  table.after(after);
  placeCaret(after);
  finish(root);
  return table;
}

/**
 * 고치던 대화문을 새 내용으로 바꾼다
 * @param {HTMLTableElement} old @param {import('./dialogue.js').Line[]} lines @param {HTMLElement} root
 * @returns {HTMLTableElement} 새 표
 */
function replaceDialogue(old, lines, root) {
  client.saveUndo();
  const table = createTable(lines);
  old.replaceWith(table);
  let next = table.nextElementSibling;
  if (!next || next.tagName !== 'P') {
    next = document.createElement('p');
    next.append(document.createElement('br'));
    table.after(next);
  }
  root.focus();
  placeCaret(next);
  finish(root);
  return table;
}

/** 텍스트·이미지가 없는 문단인지 @param {Element} el */
const isEmptyBlock = (el) => !el.textContent?.trim() && !el.querySelector('img, iframe, video, table');

/** @param {Element} el 이 요소의 처음에 커서를 둔다 */
function placeCaret(el) {
  const r = document.createRange();
  r.setStart(el, 0);
  r.collapse(true);
  const sel = getSelection();
  sel?.removeAllRanges();
  sel?.addRange(r);
}

/** 에디터에 바뀐 것을 알린다 @param {HTMLElement} root */
function finish(root) {
  client.saveUndo();
  root.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertHTML' }));
}
