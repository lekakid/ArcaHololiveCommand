import css from './style.css?inline';
import { THEME_CSS, KEY_HINT_CSS, renderKeyHint, stopKeyLeaks } from 'arca-command-client';
import { client } from '../../client.js';
import { twemoji } from '../../ui/twemoji.js';
import { createKeyRouter, swallowImeEcho } from '../../platform/ime-keys.js';
import { loadPhoto, search, groupItems, photoGlyph, createMemberPicker } from '../../common/members/api.js';
import { OtherPicker, GRADUATED_ICON, SLOT_GLYPH_CSS } from './other-picker.js';
import { LOCAL_PHOTO, OTHER_EMOJI, sameSpeaker, castIndex, addToCast, removeFromCast, replaceInCast, neighborInCast } from './speakers.js';
import { CropDialog } from './crop.js';

/** 화자가 없는 줄의 이름 칸 글자 */
const NO_SPEAKER = '화자 고르기';

/** 멤버 피커에 덧붙이는 스타일: `이 대화의 화자` 띠와 `기타 화자 추가…` 버튼 */
const MEMBER_CSS = `${SLOT_GLYPH_CSS}
.strip { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; margin-bottom: 8px; padding: 4px 8px; border-radius: 6px; background: var(--acc-field); color: var(--acc-sub); font-size: 11px; }
.strip .spk { color: var(--acc-fg); font-size: 17px; }
.strip[hidden], .add-other[hidden] { display: none; }
.add-other { margin-top: 6px; padding: 3px 6px; border: 0; border-radius: 6px; background: none; color: var(--acc-active); font: inherit; cursor: pointer; outline: none; }
.add-other:hover, .add-other:focus-visible { background: var(--acc-hover); }
`;

/**
 * 대화문 에디터. 화면 중앙의 대화상자로, Shadow DOM 안에 그린다.
 *
 * 선택 (본문에 대화문이 이미 있을 때만): 새로 만들지, 있는 대화문 중 하나를 고칠지 고른다 (choose()).
 *   ↑↓·Tab으로 옮기고 Enter로 고른다. 숫자 키 1~9는 그 번째를 바로 고른다.
 * 대사 쓰기: 줄마다 [화자 | 대사]. 새 대화문은 화자가 없는 한 줄로 시작하고 멤버 피커가 바로 뜬다 (Esc로 닫으면 화자 없이 대사를 먼저 쓸 수 있다).
 * - `이 대화의 화자`(this.members): 멤버와 기타 화자를 더한 순서대로 담는다. 새 줄의 화자와 Shift+←→가 이 순서로 돈다. 다시 고칠 때는 대화문에 나온 순서다.
 * - Shift+← / →: 그 줄의 화자를 이전 / 다음으로 바꾼다. ←→만 누르면 평소처럼 대사 필드의 커서가 움직인다
 * - Tab / Shift+Tab: 다음 / 이전 줄의 대사 필드로 (처음·마지막 줄에서는 그대로)
 * - F3 (화자 칸의 이모지를 누른 것과 같다): 화자 목록. `이 대화의 화자`가 비었으면 멤버 피커
 *     - 목록: 1~9로 바로 고르고, `+` 멤버 추가, `0` 기타 화자 추가. 안 쓴 화자는 ✕·Delete로 뺀다
 *     - 멤버 피커: Enter·클릭은 고르고 닫는다. Shift+Enter·Shift+클릭은 목록에 더하기만 하고 계속 고른다
 * - 기타 화자 창(other-picker.js): 목록·멤버 피커의 `기타 화자 추가…`, 기타 화자 줄의 F2·이름 누르기(고치기)
 * - F2 / 이름 누르기: 그 줄에만 보일 표기 이름을 고친다 (예: 한 줄만 `페코짱`). 멤버는 그대로라 순환·다시 고치기는 같은 멤버로 된다.
 *   Enter로 정하고 Esc로 그만둔다. 비우고 Enter면 멤버 이름으로 돌아간다. 그 줄의 화자를 바꾸면 표기 이름도 풀린다.
 * - Enter: 아래에 새 줄. 화자는 윗줄 화자의 다음 차례다 (두 사람이면 번갈아)
 * - Shift+Enter: 대사 안에서 줄바꿈
 * - ↑↓: 대사의 첫 줄·끝 줄에서 위아래 줄로
 * - Backspace: 빈 대사에서 누르면 그 줄을 지운다
 * - Ctrl+Enter: 본문에 넣기 (대사가 있는데 화자가 없는 줄이 있으면 그 줄의 화자부터 고르게 한다)
 * 사진 올리기(올릴 사진이 있을 때만): 넣기를 누르면 같은 글에 아직 없는 멤버 사진(프로필 사진을 쓸 때)과 기타 화자에게 고른 사진(설정과 상관없이)을
 *   한 장씩 올리며 사진마다 받는 중(멤버만)·올리는 중·완료·실패를 보인다. 다 올리면 사진을 넣은 대화문을 본문에 넣고 닫는다.
 *   실패하면 Enter·Ctrl+Enter(`다시 시도`)로 실패한 것만 다시 올리고, `이모지로 넣기`로 실패한 사진의 화자는 이모지로 넣는다.
 *   Esc·`대사 고치기`는 올리기를 멈추고 대사 쓰기로 돌아간다. 이미 올린 사진은 에디터를 닫을 때까지 기억해 다시 넣을 때 쓴다.
 * 선택·대사 쓰기는 Esc로 닫는다 (고친 것이 있으면 한 번 더 눌러야 닫힌다).
 *
 * @typedef {import('./dialogue.js').Line} Line
 * @typedef {import('./speakers.js').Speaker} Speaker
 * @typedef {HTMLDivElement & { speaker?: Speaker | null, label?: string }} RowEl  label은 그 줄에만 보일 표기 이름 (없으면 '')
 * @typedef {string | [string, string]} HintItem  글자, 또는 [키, 설명]
 * @typedef {HintItem | { label: string, items: HintItem[] }} HintPart  안내문 한 칸, 또는 이름표를 단 묶음
 */
export class DialogueEditor {
  /**
   * @param {object} opts
   * @param {(includeGraduated: boolean) => import('../../common/members/api.js').IndexedItem[]} opts.getIndex 고를 수 있는 멤버 (includeGraduated: 졸업 멤버도 넣을지)
   * @param {() => import('../../common/members/api.js').Member[]} opts.getMembers 모든 멤버 (표기 이름을 비웠을 때 시트 이름을 찾는다)
   * @param {() => import('./presets.js').Preset[]} opts.getPresets 기타 화자 프리셋 (기타 화자 창 맨 위 묶음)
   * @param {(id: string) => string} opts.photoOf 멤버 아이디 → 프로필 사진 주소 (쓰지 않거나 없으면 ''). 있으면 이모지 대신 그린다
   * @param {() => Map<string, string>} opts.existingPhotos 같은 글에 이미 올린 사진 (멤버 아이디 → 이미지 주소). 이 멤버들은 올리지 않는다
   * @param {(lines: Line[]) => void} opts.onApply 넣을 줄 (사진을 쓰는 줄은 photo에 이미지 주소)
   * @param {() => void} opts.onCancel
   */
  constructor({ getIndex, getMembers, getPresets, photoOf, existingPhotos, onApply, onCancel }) {
    this.getIndexOf = getIndex;
    /** 멤버 피커에 졸업 멤버도 보일지 (피커의 버튼으로 바꾼다) */
    this.includeGraduated = false;
    this.getMembers = getMembers;
    this.photoOf = photoOf;
    this.existingPhotos = existingPhotos;
    /** 이번에 열어 둔 동안 올린 사진 (멤버 아이디 또는 고른 사진의 키 → 이미지 주소) @type {Map<string, string>} */
    this.uploaded = new Map();
    /** 이번에 열어 둔 동안 기타 화자에게 고른 사진 (`local:` 키 → 자른 JPEG) @type {Map<string, { blob: Blob, bitmap: ImageBitmap }>} */
    this.customPhotos = new Map();
    /** 사진 올리기에서 넣을 줄 @type {Line[]} */
    this.pendingLines = [];
    /** 사진 올리기를 멈출 때 @type {AbortController | null} */
    this.uploadCtrl = null;
    this.onApply = onApply;
    this.onCancel = onCancel;
    this.isOpen = false;
    /** @type {'choose' | 'lines' | 'upload'} */
    this.stage = 'lines';
    /** 이 대화의 화자 (더한 순서 = 순환 순서) @type {Speaker[]} */
    this.members = [];
    /** 본문의 대화문을 고치는 중인지 */
    this.editing = false;
    /** 처음 연 내용 (고쳤는지 볼 때) */
    this.initial = '';
    /** Esc를 한 번 눌러 버릴지 묻는 중인지 */
    this.confirmDiscard = false;
    /** 선택에서 고르면 호출할 함수 (index: 고른 대화문, 새로 만들면 -1) @type {((index: number) => void) | null} */
    this.onChoose = null;
    /** 화자 목록(menu)을 연 줄 @type {RowEl | null} */
    this.menuRow = null;
    /** 멤버 피커·기타 화자 창을 연 줄 @type {RowEl | null} */
    this.popupRow = null;
    /** 멤버 피커를 연 곳 @type {'menu' | 'text'} */
    this.pickerFrom = 'text';
    /** 화자 칸을 눌러 창을 닫은 줄 (같은 누르기의 click에서 다시 열지 않는다) @type {RowEl | null} */
    this.justClosed = null;
    /** 바깥을 눌러 창을 닫은 누르기인지 (대화상자까지 닫지 않는다) */
    this.outsideClosed = false;

    this.host = document.createElement('div');
    this.host.setAttribute(client.hostAttribute, 'dialogue-editor');
    const root = this.host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${THEME_CSS}${KEY_HINT_CSS}${css}</style>
      <div class="backdrop" hidden>
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="acc-dialogue-title">
          <header class="head">
            <h2 id="acc-dialogue-title" class="title"></h2>
            <button type="button" class="close" aria-label="닫기">✕</button>
          </header>
          <div class="choices"></div>
          <div class="rows"></div>
          <div class="uploads" role="list" aria-label="올릴 사진" tabindex="-1"></div>
          <footer class="foot">
            <span class="hint" role="status"></span>
            <button type="button" class="back">대사 고치기</button>
            <button type="button" class="add-row">줄 추가</button>
            <button type="button" class="skip" hidden>이모지로 넣기</button>
            <button type="button" class="next primary"></button>
          </footer>
        </div>
        <div class="menu" role="listbox" aria-label="이 줄의 화자" hidden></div>
      </div>`;
    this.root = root;
    this.backdrop = root.querySelector('.backdrop');
    this.dialog = root.querySelector('.dialog');
    this.title = root.querySelector('.title');
    this.choices = root.querySelector('.choices');
    this.menu = /** @type {HTMLElement} */ (root.querySelector('.menu'));
    this.rows = root.querySelector('.rows');
    this.hint = root.querySelector('.hint');
    this.nextButton = /** @type {HTMLButtonElement} */ (root.querySelector('.next'));
    this.backButton = /** @type {HTMLButtonElement} */ (root.querySelector('.back'));
    this.skipButton = /** @type {HTMLButtonElement} */ (root.querySelector('.skip'));
    this.uploads = /** @type {HTMLElement} */ (root.querySelector('.uploads'));
    /** 고른 사진에서 쓸 부분을 고르는 창 */
    this.crop = new CropDialog(root);
    // 자르기 창이 열린 채 붙여넣은 이미지는 기타 화자 창의 새 사진이 된다
    root.addEventListener('paste', (e) => {
      if (this.crop.isOpen) this.otherPicker.handlePaste(/** @type {ClipboardEvent} */ (e));
    });

    root.querySelector('.close').addEventListener('click', () => this.cancel());
    this.backButton.addEventListener('click', () => this.stage === 'upload' && this.backToLines());
    root.querySelector('.add-row').addEventListener('click', () => this.addRowAfter(this.lastRow(), true));
    this.skipButton.addEventListener('click', () => this.stage === 'upload' && !this.uploadCtrl && this.finishApply());
    this.nextButton.addEventListener('click', () => {
      if (this.stage === 'lines') this.apply();
      else if (this.stage === 'upload') this.runUploads();
    });
    // 바깥(어두운 배경)을 누르면 Esc처럼 닫는다 (고친 것이 있으면 한 번 더). 창이 떠 있었으면 그 창만 닫는다
    this.backdrop.addEventListener('mousedown', (e) => {
      if (e.target !== this.backdrop) return;
      e.preventDefault(); // 포커스가 페이지로 빠지면 Esc를 받지 못한다
      if (this.outsideClosed || this.menuRow) {
        this.closeMenu(true);
        return;
      }
      if (this.stage === 'choose') this.cancel();
      else this.escape();
    });
    this.menu.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      const item = /** @type {HTMLElement | null} */ (target.closest('.menu-item'));
      if (!item) return;
      if (target.closest('.rm')) this.removeSpeaker(Number(item.dataset.index));
      else this.pickMenuItem(item);
    });
    root.addEventListener('mousedown', (e) => {
      const t = e.composedPath()[0];
      // 목록 밖을 누르면 닫는다 (같은 줄의 이모지를 누른 것은 click에서 닫는다)
      if (!this.menuRow) return;
      if (t instanceof Element && (t.closest('.menu') || t.closest('button.pick') === this.menuRow.querySelector('button.pick'))) return;
      this.closeMenu(false);
    });
    this.choices.addEventListener('click', (e) => {
      const choice = /** @type {HTMLElement} */ (e.target).closest('.choice');
      if (choice) this.pickChoice(Number(choice.dataset.index));
    });
    this.rows.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      const row = /** @type {RowEl | null} */ (target.closest('.row'));
      const justClosed = this.justClosed;
      this.justClosed = null;
      if (!row) return;
      // 화자 칸의 이모지는 화자 고르기, 이름은 이 줄의 표기 이름 고치기 (기타 화자 줄은 기타 화자 고치기)
      if (target.closest('button.pick')) {
        if (this.menuRow === row) this.closeMenu(true);
        else if (justClosed === row) focusText(row, true);
        else this.openSpeakers(row);
      } else if (target.closest('button.name')) this.startRename(row);
      else if (target.closest('.del')) this.removeRow(row);
    });
    // 기타 화자 줄과 멤버 줄은 쓸 수 있는 키가 달라 줄을 옮길 때마다 안내를 다시 그린다
    this.rows.addEventListener('focusin', (e) => {
      if (this.stage === 'lines' && !this.menuRow && e.target instanceof HTMLTextAreaElement) this.resetHint();
    });
    this.rows.addEventListener('input', (e) => {
      const ta = e.target;
      if (ta instanceof HTMLTextAreaElement) fitHeight(ta);
      this.cancelDiscard();
    });

    this.strip = Object.assign(document.createElement('div'), { className: 'strip' });
    this.addOtherButton = Object.assign(document.createElement('button'), { type: 'button', className: 'add-other', textContent: '＋ 기타 화자 추가…' });
    this.addOtherButton.addEventListener('click', () => {
      const row = this.popupRow;
      if (!row) return;
      this.picker.close();
      this.openOther(row, 'picker');
    });
    this.picker = createMemberPicker(
      {
        name: 'dialogue-picker',
        title: '화자 고르기',
        placeholder: '이름·별명·초성·두문자로 검색',
        emptyText: '일치하는 멤버가 없습니다',
        listHint: () => [],
        photo: (m) => this.photoOf(m.id),
        slots: { top: this.strip, bottom: this.addOtherButton },
        styles: MEMBER_CSS,
        hint: ({ result }) => {
          const back = this.pickerFrom === 'menu' ? '목록으로' : '닫기';
          return [['Enter', result ? result.label : '첫 후보'], ['Shift+Enter', '추가만 하고 계속'], ['Esc', back]];
        },
        toggles: [
          {
            label: '졸업 멤버 포함',
            icon: GRADUATED_ICON,
            flag: 'g',
            get: () => this.includeGraduated,
            set: (on) => {
              this.includeGraduated = on;
              this.refreshCandidates();
            },
          },
        ],
      },
      {
        onPick: (member, { shift }) => this.pickMember(member, shift),
        onClose: (reason) => this.onPopupClose(reason, this.pickerFrom === 'menu' ? 'addMember' : null),
        onQuery: (q) => this.showCandidates(q),
        onKey: (e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return false;
          this.apply();
          return true;
        },
      },
    );

    this.otherPicker = new OtherPicker({
      root,
      crop: this.crop,
      customPhotos: this.customPhotos,
      glyphOf: (speaker) => this.glyphOf(speaker),
      getPresets,
      getIndex,
      onDone: (speaker, info) => this.setOther(speaker, info),
      onClose: (reason, from) => {
        const row = this.popupRow;
        if (reason === 'escape' && from === 'picker' && row) this.openMemberPicker(row);
        else this.onPopupClose(reason, from === 'menu' ? 'addOther' : null);
      },
      onApply: () => this.apply(),
    });

    // 대사 필드에서 한글을 치다 바로 Enter·Tab을 누르면 조합 중인 키로 들어오므로 조합이 끝난 뒤 처리한다
    /** @type {HTMLTextAreaElement | null} */
    this.keyTarget = null;
    this.keys = createKeyRouter({
      handle: (key, shift) => this.handleTextKey(key, shift),
      willHandle: (key) => key === 'Enter' || key === 'Tab' || key === 'Escape',
    });
    this.releaseKeys = stopKeyLeaks(this.host, (e) => this.onKeyDown(e));
    root.addEventListener('compositionend', () => this.keys.onCompositionEnd());
  }

  /**
   * @param {Line[]} lines 처음 내용. 비었으면 새 대화문
   * @param {{ editing: boolean, focusIndex?: number }} mode editing: 본문의 대화문을 고치는 중, focusIndex: 처음 포커스를 둘 줄 (없으면 마지막 줄)
   */
  open(lines, { editing, focusIndex = -1 }) {
    if (!this.host.isConnected) document.body.append(this.host);
    this.host.dataset.theme = client.isDark() ? 'dark' : 'light';
    this.isOpen = true;
    this.editing = editing;
    this.uploaded = new Map();
    this.clearCustomPhotos();
    this.includeGraduated = false;
    this.confirmDiscard = false;
    this.justClosed = null;
    this.rows.replaceChildren();
    this.members = [];
    // 멤버 이름은 시트 이름으로 하고, 줄에 적힌 이름이 그와 다르면 그 줄의 표기 이름으로 본다 (아이디가 없으면 적힌 이름이 멤버 이름)
    const speakerOf = (l) =>
      l.other
        ? { id: '', emoji: l.emoji || OTHER_EMOJI, name: l.name, other: true, ...(l.photo && { photo: l.photo }) }
        : { id: l.id, emoji: l.emoji, name: this.defaultName(l) || l.name };
    // 고칠 때는 대화문에 나온 화자를 나온 순서대로 `이 대화의 화자`로 삼는다
    let last = null;
    for (const l of lines) {
      const speaker = this.cast(speakerOf(l));
      last = this.addRowAfter(last, false, speaker, l.text, l.other || l.name === speaker.name ? '' : l.name);
    }
    this.backdrop.hidden = false;
    this.showLines();
    const row = /** @type {RowEl} */ (lines.length ? (this.allRows()[focusIndex] ?? last) : this.addRowAfter(null, false));
    focusText(row, true);
    this.initial = this.snapshot();
    if (!lines.length) this.openMemberPicker(row);
  }

  /**
   * 선택: 본문에 대화문이 이미 있을 때, 새로 만들지 있는 대화문을 고칠지 묻는다.
   * 고르면 onChoose(index)를 호출한다 (새로 만들기는 -1). 고친다면 호출한 쪽이 open()으로 그 대화문을 연다.
   * @param {{ label: string, detail: string }[]} dialogues 본문의 대화문 (본문 순서)
   * @param {(index: number) => void} onChoose
   */
  choose(dialogues, onChoose) {
    if (!this.host.isConnected) document.body.append(this.host);
    this.host.dataset.theme = client.isDark() ? 'dark' : 'light';
    this.isOpen = true;
    this.stage = 'choose';
    this.dialog.dataset.stage = 'choose';
    this.onChoose = onChoose;
    this.confirmDiscard = false;
    this.title.textContent = '대화문';
    this.rows.replaceChildren();
    this.members = [];
    const items = [{ label: '새 대화문 만들기', detail: '이 자리에 새 대화문을 넣는다' }, ...dialogues];
    this.choices.replaceChildren(
      ...items.map((item, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'choice';
        button.dataset.index = String(i - 1);
        const label = Object.assign(document.createElement('span'), { className: 'label', textContent: `${i + 1}. ${item.label}` });
        const detail = Object.assign(document.createElement('span'), { className: 'detail', textContent: item.detail });
        button.append(label, detail);
        return button;
      }),
    );
    this.backdrop.hidden = false;
    this.showHint(['본문에 대화문이 있습니다', ['↑↓', '옮기기'], ['Enter', '고르기'], ['1~9', '바로 고르기'], ['Esc', '닫기']]);
    /** @type {HTMLElement} */ (this.choices.firstElementChild).focus();
    this.initial = this.snapshot();
  }

  /** 선택에서 고른다 @param {number} index 고른 대화문 (새로 만들기는 -1) */
  pickChoice(index) {
    const done = this.onChoose;
    this.onChoose = null;
    this.choices.replaceChildren();
    this.isOpen = false;
    done?.(index);
  }

  /** 선택의 키 @param {KeyboardEvent} e */
  handleChooseKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const items = /** @type {HTMLElement[]} */ (Array.from(this.choices.children));
    const i = items.indexOf(/** @type {HTMLElement} */ (this.root.activeElement));
    const move = (step) => items[(Math.max(i, 0) + step + items.length) % items.length].focus();
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) move(1);
    else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) move(-1);
    else if (e.key === 'Enter' || e.key === ' ') this.pickChoice(Number(items[Math.max(i, 0)].dataset.index));
    else if (/^[1-9]$/.test(e.key) && items[Number(e.key) - 1]) this.pickChoice(Number(e.key) - 2);
    else if (e.key === 'Escape') this.cancel();
    else return;
    e.preventDefault();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.uploadCtrl?.abort();
    this.uploadCtrl = null;
    this.uploads.replaceChildren();
    this.picker.close();
    this.otherPicker.close();
    this.crop.close();
    this.backdrop.hidden = true;
    this.rows.replaceChildren();
    this.choices.replaceChildren();
    this.onChoose = null;
    this.menuRow = null;
    this.popupRow = null;
    this.menu.hidden = true;
    this.menu.replaceChildren();
    this.members = [];
  }

  destroy() {
    this.close();
    this.clearCustomPhotos();
    this.picker.destroy();
    this.otherPicker.destroy();
    this.releaseKeys();
    this.host.remove();
  }

  cancel() {
    this.close();
    this.onCancel();
  }

  /* ── 화자 ── */

  /** `이 대화의 화자`에 더하고, 담긴 화자를 돌려준다 @param {Speaker} speaker @returns {Speaker} */
  cast(speaker) {
    this.members = addToCast(this.members, speaker);
    return this.members[castIndex(this.members, speaker)];
  }

  /** 화자를 쓰는 줄 @param {Speaker} speaker */
  rowsOf(speaker) {
    return this.allRows().filter((r) => r.speaker && sameSpeaker(r.speaker, speaker));
  }

  /** 시트에 있는 멤버 이름 (아이디가 없거나 목록에 없으면 '') @param {Speaker | Line} m */
  defaultName(m) {
    if (!m?.id) return '';
    const member = this.getIndexOf(this.includeGraduated).find((x) => x.item.id === m.id)?.item ?? this.getMembers().find((x) => x.id === m.id);
    return member ? member.ko || member.en : '';
  }

  /** 줄의 화자를 고를 화면을 연다: `이 대화의 화자`가 있으면 화자 목록, 없으면 멤버 피커 @param {RowEl} row @param {{ warn?: string }} [opts] */
  openSpeakers(row, { warn = '' } = {}) {
    if (this.members.length) this.openMenu(row, { warn });
    else this.openMemberPicker(row, { warn });
  }

  /** 창을 연 줄을 표시한다 @param {RowEl} row */
  markRow(row) {
    this.unmarkRow();
    this.popupRow = row;
    row.querySelector('.who').classList.add('open');
  }

  unmarkRow() {
    this.popupRow?.querySelector('.who')?.classList.remove('open');
    this.popupRow = null;
  }

  /** 줄의 화자 칸 위치 @param {RowEl} row */
  anchorOf(row) {
    return row.querySelector('button.pick').getBoundingClientRect();
  }

  /** @param {RowEl} row @param {{ from?: 'menu' | 'text', warn?: string }} [opts] */
  openMemberPicker(row, { from = 'text', warn = '' } = {}) {
    this.closeMenu(false);
    this.otherPicker.close();
    this.picker.close();
    this.markRow(row);
    this.pickerFrom = from;
    this.addOtherButton.hidden = from === 'menu';
    this.renderStrip();
    this.picker.open('full', this.anchorOf(row), '');
    this.showCandidates('');
    this.picker.place(this.anchorOf(row));
    if (warn) {
      this.picker.setNotice(warn, true);
      this.showHint(warn, true);
    }
  }

  renderStrip() {
    this.strip.hidden = !this.members.length;
    this.strip.replaceChildren(
      Object.assign(document.createElement('span'), { textContent: '이 대화의 화자' }),
      ...this.members.map((m) => {
        const glyph = Object.assign(document.createElement('span'), { className: 'spk', title: m.name });
        glyph.append(this.glyphOf(m));
        return glyph;
      }),
    );
  }

  /** 멤버 피커의 후보 가운데 이 대화에 없는 멤버와 있는 멤버를 나눈다 */
  splitIndex() {
    /** @type {[import('../../common/members/api.js').IndexedItem[], import('../../common/members/api.js').IndexedItem[]]} */
    const parts = [[], []];
    for (const entry of this.getIndexOf(this.includeGraduated)) parts[castIndex(this.members, speakerOfMember(entry.item)) < 0 ? 0 : 1].push(entry);
    return parts;
  }

  /** @param {string} q */
  showCandidates(q) {
    const [rest, inCast] = this.splitIndex();
    if (!q.trim()) this.picker.setGroups(groupItems(rest));
    else {
      this.picker.setGroups([
        { name: '검색 결과', results: search(rest, q) },
        { name: '이미 이 대화에 있는 화자', results: search(inCast, q) },
      ]);
    }
  }

  /** 피커 후보를 리렌더하되 스크롤과 강조된 멤버는 그대로 둔다 */
  refreshCandidates() {
    const scrollTop = this.picker.body.scrollTop;
    const current = this.picker.active >= 0 ? this.picker.results[this.picker.active]?.item : null;
    this.showCandidates(this.picker.input.value);
    this.picker.body.scrollTop = scrollTop;
    const at = current ? this.picker.results.findIndex((r) => r.item === current) : -1;
    if (at >= 0) this.picker.setActive(at, false);
  }

  /**
   * 멤버 피커에서 골랐다. Shift를 누른 채면 피커를 닫지 않고 `이 대화의 화자`에 더하기만 한다 (화자가 없는 줄은 이 화자가 된다)
   * @param {import('../../common/members/api.js').Member} member @param {boolean} shift
   */
  pickMember(member, shift) {
    const row = this.popupRow;
    if (!row) return;
    const searched = !!this.picker.input.value.trim();
    const scrollTop = this.picker.body.scrollTop;
    // 검색 결과가 아니라 검색어 없는 목록에서의 자리를 본다 (고른 뒤에는 그 목록으로 돌아간다)
    const at = groupItems(this.splitIndex()[0])
      .flatMap((g) => g.results)
      .findIndex((r) => r.item === member);
    const before = this.members.length;
    const speaker = this.cast(speakerOfMember(member));
    if (this.members.length !== before) this.cancelDiscard();
    if (!shift || !row.speaker) {
      if (!row.speaker || !sameSpeaker(row.speaker, speaker)) {
        this.setSpeaker(row, speaker);
        this.cancelDiscard();
      }
    }
    if (!shift) {
      this.closePopup(row);
      return;
    }
    this.picker.input.value = '';
    this.renderStrip();
    this.showCandidates('');
    if (!searched) this.picker.body.scrollTop = scrollTop;
    // 고른 멤버가 빠져 다음 멤버가 그 자리로 당겨진다
    if (searched) this.picker.setActive(0);
    else if (at >= 0) this.picker.setActive(Math.min(at, this.picker.results.length - 1));
  }

  /** 멤버 피커를 닫고 그 줄의 대사 필드로 @param {RowEl} row */
  closePopup(row) {
    this.picker.close();
    this.unmarkRow();
    focusText(row, true);
    this.resetHint();
  }

  /**
   * 멤버 피커·기타 화자 창을 정하지 않고 닫았다
   * @param {'escape' | 'outside'} reason @param {'addMember' | 'addOther' | null} menuFocus 화자 목록에서 열었으면 돌아갈 항목
   */
  onPopupClose(reason, menuFocus) {
    const row = this.popupRow;
    this.unmarkRow();
    if (!this.isOpen || !row?.isConnected) return;
    if (reason === 'escape') {
      if (menuFocus) this.openSpeakers(row, {});
      else focusText(row, true);
      if (menuFocus) /** @type {HTMLElement | null} */ (this.menu.querySelector(`[data-kind="${menuFocus}"]`))?.focus();
    } else {
      // 누른 곳이 대화상자 밖이거나 같은 줄의 화자 칸이면 같은 누르기가 닫거나 다시 열지 않게 기억해 둔다
      this.outsideClosed = true;
      this.justClosed = row;
      // click은 mouseup과 같은 작업에서 일어나므로 그 뒤에 잊는다
      window.addEventListener('mouseup', () => setTimeout(() => (this.justClosed = null)), { capture: true, once: true });
      setTimeout(() => {
        this.outsideClosed = false;
        // 누른 곳이 포커스를 받지 않았으면 대사 필드로 (키를 계속 받게)
        if (this.isOpen && this.stage === 'lines' && !this.root.activeElement && !this.picker.isOpen && !this.otherPicker.isOpen) focusText(row, true);
      });
    }
    if (!this.menuRow) this.resetHint();
  }

  /**
   * 기타 화자 창 열기
   * @param {RowEl} row @param {'menu' | 'picker' | 'text'} from @param {Speaker | null} [old] 고칠 화자
   */
  openOther(row, from, old = null) {
    this.closeMenu(false);
    this.picker.close();
    this.markRow(row);
    this.otherPicker.open(this.anchorOf(row), { old, count: old ? this.rowsOf(old).length : 0, from });
  }

  /** 기타 화자 창에서 정했다 @param {Speaker} speaker @param {{ old: Speaker | null, all: boolean }} info */
  setOther(speaker, { old, all }) {
    const row = this.popupRow;
    this.unmarkRow();
    if (!row) return;
    if (old && sameSpeaker(old, speaker)) {
      focusText(row, true);
      this.resetHint();
      return;
    }
    if (old && all) {
      const rows = this.rowsOf(old);
      this.members = replaceInCast(this.members, old, speaker);
      const next = this.members[castIndex(this.members, speaker)];
      for (const r of rows) this.setSpeaker(r, next);
    } else {
      this.setSpeaker(row, this.cast(speaker));
    }
    this.cancelDiscard();
    focusText(row, true);
    this.resetHint();
  }

  /** 멤버 목록·프리셋이 새로 들어오면 열려 있는 창을 다시 맞춘다 */
  refresh() {
    if (this.picker.isOpen) this.refreshCandidates();
    this.otherPicker.refresh();
  }

  /* ── 대사 쓰기 ── */

  showLines() {
    this.stage = 'lines';
    this.dialog.dataset.stage = 'lines';
    this.title.textContent = this.editing ? '대화문 고치기' : '대화문 만들기';
    this.nextButton.textContent = this.editing ? '바꾸기' : '넣기';
    this.nextButton.disabled = false;
    this.skipButton.hidden = true;
    this.resetHint();
  }

  /**
   * 새 줄의 화자: after와 그 위 줄 가운데 가장 가까운, `이 대화의 화자`를 쓰는 줄의 다음 차례. 없으면 첫 화자, 화자가 없으면 null
   * @param {RowEl | null} after @returns {Speaker | null}
   */
  nextSpeaker(after) {
    for (let r = after; r; r = /** @type {RowEl | null} */ (r.previousElementSibling)) {
      if (castIndex(this.members, r.speaker) >= 0) return neighborInCast(this.members, r.speaker, 1);
    }
    return this.members[0] ?? null;
  }

  /**
   * after 뒤에 줄을 만든다 (after가 null이면 맨 앞)
   * @param {RowEl | null} after
   * @param {boolean} focus 만든 줄의 대사 필드로 옮겨 갈지
   * @param {Speaker | null} [speaker] 비우면 nextSpeaker(after)
   * @param {string} [text]
   * @param {string} [label] 그 줄에만 보일 표기 이름
   */
  addRowAfter(after, focus, speaker, text = '', label = '') {
    const row = /** @type {RowEl} */ (document.createElement('div'));
    row.className = 'row';
    row.innerHTML = `
      <span class="who">
        <button type="button" class="pick" tabindex="-1"><span class="glyph"></span></button>
        <button type="button" class="name" tabindex="-1"></button>
      </span>
      <textarea class="say" rows="1" placeholder="대사" aria-label="대사" spellcheck="false"></textarea>
      <button type="button" class="del" tabindex="-1" aria-label="이 줄 지우기" title="이 줄 지우기">✕</button>`;
    if (after) after.after(row);
    else this.rows.prepend(row);
    this.setSpeaker(row, speaker === undefined ? this.nextSpeaker(after) : speaker, label);
    const ta = textOf(row);
    ta.value = text;
    fitHeight(ta);
    if (focus) focusText(row);
    return row;
  }

  /** @param {RowEl} row */
  removeRow(row) {
    if (this.allRows().length <= 1) {
      textOf(row).value = '';
      focusText(row);
      return;
    }
    const prev = /** @type {RowEl | null} */ (row.previousElementSibling ?? row.nextElementSibling);
    row.remove();
    if (prev) focusText(prev, true);
  }

  /** 화자 이미지: 기타 화자에게 고른 사진, 멤버 프로필 사진(없으면 이모지, 2·3개면 대각선) @param {Speaker} speaker */
  glyphOf(speaker) {
    if (speaker.photo) return this.customGlyph(speaker.photo, speaker.emoji);
    const photo = this.photoOf(speaker.id);
    return photo ? photoGlyph(photo, speaker.emoji) : emojiGlyph(speaker.emoji);
  }

  /**
   * 기타 화자의 동그란 사진. 고른 사진은 canvas에 그리고(사이트 CSP가 blob:·data: 이미지를 막는다), 본문에서 읽은 주소는 <img>로 그린다.
   * 그릴 수 없으면 이모지
   * @param {string} photo Speaker.photo @param {string} emoji
   */
  customGlyph(photo, emoji) {
    const span = Object.assign(document.createElement('span'), { className: 'photo' });
    if (photo.startsWith(LOCAL_PHOTO)) {
      const bitmap = this.customPhotos.get(photo)?.bitmap;
      if (!bitmap) return emojiGlyph(emoji);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      span.append(canvas);
      return span;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.addEventListener('error', () => {
      span.className = '';
      span.replaceChildren(emojiGlyph(emoji));
    });
    img.src = photo;
    span.append(img);
    return span;
  }

  /** 고른 사진을 버린다 */
  clearCustomPhotos() {
    for (const { bitmap } of this.customPhotos.values()) bitmap.close();
    this.customPhotos.clear();
  }

  /** @param {RowEl} row @param {Speaker | null} speaker @param {string} [label] 그 줄에만 보일 표기 이름 (화자를 바꾸면 풀린다) */
  setSpeaker(row, speaker, label = '') {
    row.speaker = speaker;
    row.label = speaker && !speaker.other && label !== speaker.name ? label : '';
    const who = row.querySelector('.who');
    who.classList.toggle('other', !!speaker?.other);
    who.classList.toggle('none', !speaker);
    row.querySelector('.glyph').replaceChildren(speaker ? this.glyphOf(speaker) : '＋');
    const pick = /** @type {HTMLElement} */ (row.querySelector('button.pick'));
    pick.title = '이 줄의 화자 고르기 (F3) · 대사 칸에서 Shift+← / →로도 바꾼다';
    pick.setAttribute('aria-label', '이 줄의 화자 고르기');
    const name = /** @type {HTMLElement} */ (row.querySelector('button.name'));
    name.textContent = speaker ? displayName(row) : NO_SPEAKER;
    name.classList.toggle('custom', !!row.label);
    if (!speaker) name.title = `${NO_SPEAKER} (F3)`;
    else if (speaker.other) name.title = `기타 화자 ${speaker.name} · 눌러서 고치기 (F2)`;
    else name.title = row.label ? `${speaker.name} (이 줄만 '${row.label}') · 눌러서 바꾸기 (F2)` : '이 줄의 표기 이름 바꾸기 (F2)';
  }

  /** 줄의 표기 이름 필드를 연다 @param {RowEl} row */
  startRename(row) {
    if (row.querySelector('.name-input')) return;
    this.closeMenu(false);
    if (!row.speaker) {
      this.openSpeakers(row);
      return;
    }
    if (row.speaker.other) {
      this.openOther(row, 'text', row.speaker);
      return;
    }
    const speaker = row.speaker;
    const who = /** @type {HTMLElement} */ (row.querySelector('.who'));
    const nameButton = /** @type {HTMLElement} */ (row.querySelector('button.name'));
    // 버튼 안의 입력 필드는 누르거나 칠 수 없으므로 이름 버튼을 잠시 입력 필드로 바꾼다
    const input = document.createElement('input');
    input.className = 'name-input';
    input.value = displayName(row);
    input.placeholder = speaker.name;
    input.setAttribute('aria-label', '이 줄의 표기 이름');
    input.spellcheck = false;
    // 바깥을 누르는 등 포커스가 빠지면 친 대로 정한다
    input.addEventListener('blur', () => this.finishRename(row, input, true));
    who.classList.add('editing');
    nameButton.hidden = true;
    nameButton.after(input);
    input.focus();
    input.select();
    this.showHint(['이 줄에만 보일 이름', ['Enter', '정하기'], ['Esc', '그만두기'], `비우면 ${speaker.name}`]);
  }

  /** 표기 이름 필드를 닫는다 @param {RowEl} row @param {HTMLInputElement} input @param {boolean} save 친 이름으로 정할지 */
  finishRename(row, input, save) {
    if (!input.isConnected || input.dataset.done) return;
    input.dataset.done = '1';
    if (save && row.speaker) {
      const before = row.label;
      this.setSpeaker(row, row.speaker, input.value.trim());
      if (row.label !== before) this.cancelDiscard();
    }
    input.remove();
    row.querySelector('.who')?.classList.remove('editing');
    /** @type {HTMLElement} */ (row.querySelector('button.name')).hidden = false;
    this.resetHint();
    focusText(row, true);
  }

  /**
   * 줄의 화자 목록을 이모지 아래에 연다. `이 대화의 화자`(1~9)와, 그 아래 고정된 `멤버 추가…`(+)·`기타 화자 추가…`(0)
   * @param {RowEl} row @param {{ warn?: string }} [opts] warn: 목록 위에 보일 경고
   */
  openMenu(row, { warn = '' } = {}) {
    this.closeMenu(false);
    this.picker.close();
    this.otherPicker.close();
    this.unmarkRow();
    this.menuRow = row;
    row.querySelector('.who').classList.add('open');
    const span = (className, text = '') => Object.assign(document.createElement('span'), { className, textContent: text });
    /** @param {string} kind @param {Node | string} glyphNode @param {string} label @param {string} key */
    const item = (kind, glyphNode, label, key) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'menu-item';
      button.dataset.kind = kind;
      button.setAttribute('role', 'option');
      const glyph = span('glyph');
      glyph.append(glyphNode);
      const name = span('label', label);
      name.title = label;
      button.append(glyph, name, span('check'), span('rm'), span('key', key));
      return button;
    };
    let unused = false;
    const list = Object.assign(document.createElement('div'), { className: 'menu-list' });
    list.append(
      ...this.members.map((m, i) => {
        const button = item('speaker', this.glyphOf(m), m.name, i < 9 ? String(i + 1) : '');
        button.dataset.index = String(i);
        if (m.other) button.classList.add('other');
        if (row.speaker && sameSpeaker(m, row.speaker)) {
          button.setAttribute('aria-selected', 'true');
          button.querySelector('.check').textContent = '✓';
        }
        if (!this.rowsOf(m).length) {
          unused = true;
          const rm = button.querySelector('.rm');
          rm.textContent = '✕';
          /** @type {HTMLElement} */ (rm).title = '이 대화에서 빼기 (Delete)';
        }
        return button;
      }),
    );
    const alert = Object.assign(document.createElement('div'), { className: 'menu-warn', textContent: warn, hidden: !warn });
    alert.setAttribute('role', 'alert');
    this.menu.replaceChildren(
      alert,
      Object.assign(document.createElement('div'), { className: 'menu-title', textContent: '이 대화의 화자' }),
      list,
      Object.assign(document.createElement('div'), { className: 'menu-sep' }),
      item('addMember', '＋', '멤버 추가…', '+'),
      item('addOther', '＋', '기타 화자 추가…', '0'),
    );
    this.menu.hidden = false;
    this.placeMenu();
    const items = this.menuItems();
    (items.find((x) => x.hasAttribute('aria-selected')) ?? items[0])?.focus();
    this.showHint(
      warn || [['1~9', '바로 고르기'], ['+', '멤버 추가'], ['0', '기타 화자 추가'], ...(unused ? [/** @type {HintItem} */ (['Delete', '안 쓴 화자 빼기'])] : []), ['Esc', '닫기']],
      !!warn,
    );
  }

  menuItems() {
    return /** @type {HTMLElement[]} */ (Array.from(this.menu.querySelectorAll('.menu-item')));
  }

  /** 목록을 이모지 버튼 바로 아래에 둔다 (아래 공간이 없으면 위). 대화상자에 잘리지 않게 대화상자 밖(화면 기준)에 띄운다 */
  placeMenu() {
    const row = this.menuRow;
    if (!row) return;
    const anchor = this.anchorOf(row);
    const margin = 8;
    const h = this.menu.offsetHeight;
    let top = anchor.bottom + 2;
    if (top + h > innerHeight - margin) top = anchor.top - h - 2;
    this.menu.style.left = `${Math.max(margin, Math.min(anchor.left, innerWidth - this.menu.offsetWidth - margin))}px`;
    this.menu.style.top = `${Math.max(margin, Math.min(top, innerHeight - h - margin))}px`;
  }

  /** 목록에서 고른 항목 @param {HTMLElement} item */
  pickMenuItem(item) {
    const row = this.menuRow;
    if (!row) return;
    if (item.dataset.kind === 'addMember') this.openMemberPicker(row, { from: 'menu' });
    else if (item.dataset.kind === 'addOther') this.openOther(row, 'menu');
    else this.pickSpeaker(this.members[Number(item.dataset.index)]);
  }

  /** 화자 목록을 닫는다 @param {boolean} refocus 그 줄의 대사 필드로 포커스를 돌려줄지 */
  closeMenu(refocus) {
    const row = this.menuRow;
    if (!row) return;
    this.menuRow = null;
    row.querySelector('.who')?.classList.remove('open');
    this.menu.hidden = true;
    this.menu.replaceChildren();
    if (refocus && row.isConnected) focusText(row, true);
    // 안내는 포커스를 옮긴 뒤에 그린다 (포커스가 간 줄에 따라 키가 다르다)
    this.resetHint();
  }

  /** 목록에서 고른 화자로 그 줄의 화자를 바꾼다 @param {Speaker | undefined} speaker */
  pickSpeaker(speaker) {
    const row = this.menuRow;
    if (!row || !speaker) return;
    if (!row.speaker || !sameSpeaker(row.speaker, speaker)) {
      this.setSpeaker(row, speaker);
      this.cancelDiscard();
    }
    this.closeMenu(true);
  }

  /** 어느 줄도 쓰지 않는 화자를 `이 대화의 화자`에서 뺀다 @param {number} index */
  removeSpeaker(index) {
    const row = this.menuRow;
    const speaker = this.members[index];
    if (!row || !speaker || this.rowsOf(speaker).length) return;
    this.members = removeFromCast(this.members, speaker);
    this.cancelDiscard();
    if (!this.members.length) {
      this.openMemberPicker(row);
      return;
    }
    this.openMenu(row);
    this.menuItems()[Math.min(index, this.members.length - 1)]?.focus();
  }

  /** 화자 목록의 키 @param {KeyboardEvent} e */
  handleMenuKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const row = /** @type {RowEl} */ (this.menuRow);
    const items = this.menuItems();
    const i = items.indexOf(/** @type {HTMLElement} */ (this.root.activeElement));
    const move = (step) => items[(Math.max(i, 0) + step + items.length) % items.length]?.focus();
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) move(1);
    else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) move(-1);
    else if (e.key === 'Enter' || e.key === ' ') items[Math.max(i, 0)] && this.pickMenuItem(items[Math.max(i, 0)]);
    else if (/^[1-9]$/.test(e.key)) this.pickSpeaker(this.members[Number(e.key) - 1]);
    else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') this.openMemberPicker(row, { from: 'menu' });
    else if (e.key === '0') this.openOther(row, 'menu');
    else if (e.key === 'Delete' && items[i]?.dataset.kind === 'speaker') this.removeSpeaker(Number(items[i].dataset.index));
    else if (e.key === 'Escape') this.closeMenu(true);
    else return;
    e.preventDefault();
  }

  /** 줄의 화자를 `이 대화의 화자`에서 다음(back이면 이전)으로 바꾼다 @param {RowEl} row @param {boolean} back */
  cycleSpeaker(row, back) {
    const next = neighborInCast(this.members, row.speaker, back ? -1 : 1);
    if (!next || (row.speaker && sameSpeaker(row.speaker, next))) {
      this.showHint(['바꿀 화자가 없습니다', ['F3', '화자 추가']]);
      return;
    }
    this.setSpeaker(row, next);
    this.cancelDiscard();
    this.resetHint();
  }

  apply() {
    if (this.stage !== 'lines') return;
    this.closeMenu(false);
    this.picker.close();
    this.otherPicker.close();
    this.unmarkRow();
    // 대사가 빈 줄은 넣지 않는다
    const written = this.allRows().filter((row) => textOf(row).value.trim());
    const unset = written.find((row) => !row.speaker);
    if (unset) {
      focusText(unset, true);
      this.openSpeakers(unset, { warn: '이 줄의 화자를 골라야 넣을 수 있습니다' });
      return;
    }
    /** @type {Line[]} */
    const lines = written.map((row) => ({ .../** @type {Speaker} */ (row.speaker), name: displayName(row), text: textOf(row).value.replace(/\s+$/, '') }));
    if (!lines.length) {
      this.showHint('대사를 한 줄 이상 써 주세요', true);
      return;
    }
    this.pendingLines = lines;
    this.reuse = this.existingPhotos();
    if (this.photosToUpload().length) this.showUploads();
    else this.finishApply();
  }

  /**
   * 줄의 사진을 올릴 때 쓰는 키: 멤버는 아이디, 기타 화자는 고른 사진의 키. 올릴 것이 없으면 ''
   * @param {Line} l
   */
  uploadKey(l) {
    if (l.other) return l.photo?.startsWith(LOCAL_PHOTO) ? l.photo : '';
    return this.photoOf(l.id) && !this.reuse?.has(l.id) ? l.id : '';
  }

  /** 넣을 줄 가운데 사진을 올려야 하는 줄 (사진마다 하나. 같은 글에 있거나 이미 올린 사진은 빼고, 처음 나온 줄 순서로) @returns {Line[]} */
  photosToUpload() {
    const seen = new Set();
    return this.pendingLines.filter((l) => {
      const key = this.uploadKey(l);
      if (!key || seen.has(key) || this.uploaded.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /** 넣을 줄에 사진 주소를 붙여 본문에 넣고 닫는다. 사진이 없거나 올리지 못한 화자는 이모지로 둔다 */
  finishApply() {
    const photoUrl = (l) => {
      // 고른 사진의 키(local:)는 본문에 넣지 않는다. 이미 주소인 사진은 그대로 넣는다
      if (l.other) return l.photo?.startsWith(LOCAL_PHOTO) ? (this.uploaded.get(l.photo) ?? '') : (l.photo ?? '');
      return this.photoOf(l.id) ? this.reuse?.get(l.id) || this.uploaded.get(l.id) || '' : '';
    };
    const lines = this.pendingLines.map((l) => ({ ...l, photo: photoUrl(l) }));
    this.close();
    this.onApply(lines);
  }

  /* ── 사진 올리기 ── */

  showUploads() {
    this.stage = 'upload';
    this.dialog.dataset.stage = 'upload';
    this.title.textContent = '사진 올리기';
    this.confirmDiscard = false;
    this.uploads.replaceChildren(
      ...this.photosToUpload().map((l) => {
        const item = document.createElement('div');
        item.className = 'upload';
        item.setAttribute('role', 'listitem');
        item.dataset.key = this.uploadKey(l);
        const glyph = Object.assign(document.createElement('span'), { className: 'glyph' });
        glyph.append(l.other ? this.customGlyph(l.photo, l.emoji) : photoGlyph(this.photoOf(l.id), l.emoji));
        const name = Object.assign(document.createElement('span'), { className: 'label', textContent: (!l.other && this.defaultName(l)) || l.name });
        const status = Object.assign(document.createElement('span'), { className: 'status' });
        item.append(glyph, name, status);
        return item;
      }),
    );
    // 숨겨진 대사 필드에 있던 포커스가 페이지로 빠지면 키(Esc 등)를 받지 못하므로 목록으로 옮긴다
    this.uploads.focus();
    this.runUploads();
  }

  /** 사진마다의 상태 @param {HTMLElement} item @param {'wait' | 'fetch' | 'upload' | 'done' | 'fail'} state @param {string} [why] */
  setUploadState(item, state, why = '') {
    item.dataset.state = state;
    const text = { wait: '기다리는 중', fetch: '사진 받는 중…', upload: '올리는 중…', done: '완료 ✓', fail: `실패: ${why}` }[state];
    /** @type {HTMLElement} */ (item.querySelector('.status')).textContent = text;
  }

  /** 아직 올리지 못한 사진을 모두 동시에 올린다 (멤버 사진은 먼저 받는다). 다 올리면 넣는다 */
  async runUploads() {
    if (this.stage !== 'upload' || this.uploadCtrl) return;
    const ctrl = new AbortController();
    this.uploadCtrl = ctrl;
    const items = /** @type {HTMLElement[]} */ (Array.from(this.uploads.children)).filter((item) => !this.uploaded.has(item.dataset.key));
    items.forEach((item) => this.setUploadState(item, 'wait'));
    this.nextButton.textContent = '올리는 중…';
    this.nextButton.disabled = true;
    this.skipButton.hidden = true;
    this.resetHint();
    const results = await Promise.all(
      items.map(async (item) => {
        const key = /** @type {string} */ (item.dataset.key);
        const local = key.startsWith(LOCAL_PHOTO);
        try {
          // 고른 사진은 이미 갖고 있어 받지 않는다
          if (!local) this.setUploadState(item, 'fetch');
          const blob = local ? this.customPhotos.get(key)?.blob : await loadPhoto(this.photoOf(key));
          if (ctrl.signal.aborted) return false;
          if (!blob) throw new Error('사진을 받지 못했습니다');
          this.setUploadState(item, 'upload');
          const [res] = await client.upload([new File([blob], local ? 'photo.jpg' : `${key}.jpg`, { type: 'image/jpeg' })], { signal: ctrl.signal });
          if (ctrl.signal.aborted) return false;
          this.uploaded.set(key, res.link);
          this.setUploadState(item, 'done');
          return true;
        } catch (e) {
          if (ctrl.signal.aborted) return false;
          // 이미지 업로드(아카커맨드)는 '1번째 이미지를 올리지 못했습니다 (…)'로 알린다. 한 장씩 올리므로 오류 메시지만 보인다
          const msg = e instanceof Error ? e.message : String(e);
          this.setUploadState(item, 'fail', msg.match(/\((.+)\)$/)?.[1] ?? msg);
          return false;
        }
      }),
    );
    if (ctrl.signal.aborted) return;
    this.uploadCtrl = null;
    if (results.every(Boolean)) {
      this.showHint('사진을 모두 올렸습니다. 대화문을 넣습니다');
      // 완료 표시를 잠깐 보인 뒤 넣는다
      setTimeout(() => {
        if (this.isOpen && this.stage === 'upload' && !this.uploadCtrl) this.finishApply();
      }, 400);
      return;
    }
    this.nextButton.textContent = '다시 시도';
    this.nextButton.disabled = false;
    this.skipButton.hidden = false;
    this.resetHint();
    this.nextButton.focus();
  }

  /** 사진 올리기를 그만두고 대사 쓰기로 돌아간다 (올리던 것은 멈춘다. 이미 올린 사진은 기억해 둔다) */
  backToLines() {
    this.uploadCtrl?.abort();
    this.uploadCtrl = null;
    this.uploads.replaceChildren();
    this.showLines();
    this.resetHint();
    const rows = this.allRows();
    if (rows.length) focusText(rows[rows.length - 1], true);
  }

  /* ── 키 ── */

  /** @param {KeyboardEvent} e */
  onKeyDown(e) {
    if (swallowImeEcho(e) || !this.isOpen) return;
    // 자르기 창이 열려 있으면 모든 키는 그 창의 것이다
    if (this.crop.isOpen) {
      this.crop.handleKey(e);
      return;
    }
    if (this.picker.isOpen || this.otherPicker.isOpen) return;
    if (this.stage === 'choose') {
      this.handleChooseKey(e);
      return;
    }
    if (this.stage === 'upload') {
      this.handleUploadKey(e);
      return;
    }
    if (this.menuRow) {
      this.handleMenuKey(e);
      return;
    }
    const target = e.composedPath()[0];
    if (target instanceof HTMLInputElement && target.classList.contains('name-input')) {
      // 한글 조합 중의 Enter는 조합을 끝내는 키라 정하지 않는다 (조합이 끝난 뒤 Enter를 한 번 더 누른다)
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      this.finishRename(/** @type {RowEl} */ (target.closest('.row')), target, e.key === 'Enter');
      // Ctrl+Enter는 이름을 정한 뒤 넣기까지 한다
      if (!(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) {
      e.preventDefault();
      this.apply();
      return;
    }
    if (target instanceof HTMLInputElement) return; // 표기 이름 필드의 다른 키는 그대로 둔다
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (target instanceof HTMLTextAreaElement) {
      if (e.key === 'F2' && !e.shiftKey) {
        e.preventDefault();
        this.startRename(/** @type {RowEl} */ (target.closest('.row')));
        return;
      }
      if (e.key === 'F3' && !e.shiftKey) {
        e.preventDefault(); // 브라우저의 '다음 찾기'를 막는다
        this.openSpeakers(/** @type {RowEl} */ (target.closest('.row')));
        return;
      }
      this.keyTarget = target;
      if (this.keys.onKeyDown(e)) return;
      if (this.handleTextNav(e, target)) e.preventDefault();
      return;
    }
    // 버튼의 Enter·Space는 직접 누른다. stopKeyLeaks가 키 이벤트를 window에서 끊으면
    // Firefox는 버튼의 기본 동작(클릭)을 실행하지 않는다
    if ((e.key === 'Enter' || e.key === ' ') && target instanceof HTMLButtonElement && !e.isComposing) {
      e.preventDefault();
      target.click();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      this.escape();
    } else if (e.key === 'Tab') {
      this.trapFocus(e);
    }
  }

  /** 사진 올리기의 키: Esc는 대사 쓰기로, Ctrl+Enter는 다시 시도, 버튼의 Enter·Space는 누르기, Tab은 대화상자 안에서 돈다 @param {KeyboardEvent} e */
  handleUploadKey(e) {
    if (e.isComposing) return;
    const target = e.composedPath()[0];
    if (e.key === 'Escape') this.backToLines();
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) this.nextButton.disabled || this.nextButton.click();
    else if ((e.key === 'Enter' || e.key === ' ') && target instanceof HTMLButtonElement) target.click();
    else if (e.key === 'Tab') {
      this.trapFocus(e);
      return;
    } else return;
    e.preventDefault();
  }

  /** 대사 필드의 Enter·Tab·Esc. 처리했으면 true */
  handleTextKey(key, shift) {
    const ta = this.keyTarget;
    const row = /** @type {RowEl | null} */ (ta?.closest('.row'));
    if (!ta || !row) return false;
    switch (key) {
      case 'Escape':
        this.escape();
        return true;
      case 'Enter':
        if (shift) return false; // 대사 안의 줄바꿈
        this.addRowAfter(row, true);
        return true;
      case 'Tab': {
        // 다음·이전 줄로 옮긴다. 처음·마지막 줄에서는 대화상자 밖으로 나가지 않게 그 자리에 둔다
        const to = /** @type {RowEl | null} */ (shift ? row.previousElementSibling : row.nextElementSibling);
        if (to) focusText(to, true);
        return true;
      }
      default:
        return false;
    }
  }

  /** 대사 필드의 ↑↓·Shift+←→·Backspace. 처리했으면 true @param {KeyboardEvent} e @param {HTMLTextAreaElement} ta */
  handleTextNav(e, ta) {
    if (e.isComposing || e.keyCode === 229) return false;
    const row = /** @type {RowEl} */ (ta.closest('.row'));
    // Shift+←→는 텍스트를 선택하지 않고 그 줄의 화자를 바꾼다
    if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      this.cycleSpeaker(row, e.key === 'ArrowLeft');
      return true;
    }
    if (e.shiftKey || ta.selectionStart !== ta.selectionEnd) return false;
    const caret = ta.selectionStart;
    if (e.key === 'ArrowUp' && !ta.value.slice(0, caret).includes('\n')) {
      const prev = /** @type {RowEl | null} */ (row.previousElementSibling);
      if (!prev) return false;
      focusText(prev, true);
      return true;
    }
    if (e.key === 'ArrowDown' && !ta.value.slice(caret).includes('\n')) {
      const next = /** @type {RowEl | null} */ (row.nextElementSibling);
      if (!next) return false;
      focusText(next, true);
      return true;
    }
    if (e.key === 'Backspace' && ta.value === '' && this.allRows().length > 1) {
      this.removeRow(row);
      return true;
    }
    return false;
  }

  /** Esc: 고친 것이 없으면 닫고, 있으면 한 번 더 눌러야 닫는다 */
  escape() {
    if (this.stage === 'upload') {
      this.backToLines();
      return;
    }
    if (this.snapshot() === this.initial || this.confirmDiscard) {
      this.cancel();
      return;
    }
    this.confirmDiscard = true;
    this.showHint('고친 내용을 버리려면 Esc를 한 번 더 누르세요', true);
  }

  cancelDiscard() {
    if (!this.confirmDiscard) return;
    this.confirmDiscard = false;
    this.resetHint();
  }

  /** Tab이 대화상자 밖으로 나가지 않게 한다 @param {KeyboardEvent} e */
  trapFocus(e) {
    const items = Array.from(this.root.querySelectorAll('button:not([tabindex="-1"]), textarea')).filter(
      (el) => /** @type {HTMLElement} */ (el).offsetParent !== null && !(/** @type {HTMLButtonElement} */ (el).disabled),
    );
    if (!items.length) return;
    const i = items.indexOf(/** @type {Element} */ (this.root.activeElement));
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      /** @type {HTMLElement} */ (items[items.length - 1]).focus();
    } else if (!e.shiftKey && i === items.length - 1) {
      e.preventDefault();
      /** @type {HTMLElement} */ (items[0]).focus();
    }
  }

  /**
   * 꼬리의 안내문. 문자열, 또는 [키, 설명]·문자열·이름표를 단 묶음을 섞은 목록
   * (키는 키 모양으로 그린다. `Ctrl+Enter`처럼 +로 이은 키는 나눠 그린다. 묶음은 이름표와 함께 한 덩어리로 보인다)
   * @param {string | HintPart[]} parts @param {boolean} [warn]
   */
  showHint(parts, warn = false) {
    this.hint.replaceChildren(...renderHintParts(typeof parts === 'string' ? [parts] : parts));
    this.hint.classList.toggle('warn', warn);
  }

  resetHint() {
    if (this.confirmDiscard) return;
    if (this.stage === 'upload') {
      this.showHint(
        this.uploadCtrl
          ? ['같은 글에 없는 사진을 올리는 중입니다', ['Esc', '멈추고 대사 고치기']]
          : ['올리지 못한 사진이 있습니다', ['Ctrl+Enter', '다시 시도'], ['Esc', '대사 고치기']],
        !this.uploadCtrl,
      );
      return;
    }
    // 포커스가 있는 줄의 화자에 따라 F2가 하는 일이 다르다
    const active = this.root.activeElement;
    const row = /** @type {RowEl | null} */ (active instanceof HTMLElement ? active.closest('.row') : null);
    // 줄의 화자를 고치는 키와 대사를 쓰는 키를 묶음으로 나눠 보인다
    this.showHint([
      {
        label: '화자',
        items: [
          ...(this.members.length > 1 ? [/** @type {HintItem} */ (['Shift+←→', '화자 바꾸기'])] : []),
          ['F3', '화자 고르기·추가'],
          ...(row?.speaker ? [/** @type {HintItem} */ (['F2', row.speaker.other ? '기타 화자 고치기' : '이름 고치기'])] : []),
        ],
      },
      {
        label: '대사',
        items: [['Tab', '줄 이동'], ['Enter', '새 줄'], ['Shift+Enter', '줄바꿈'], ['Ctrl+Enter', this.nextButton.textContent]],
      },
    ]);
  }

  /** @returns {RowEl[]} */
  allRows() {
    return /** @type {RowEl[]} */ (Array.from(this.rows.children));
  }

  lastRow() {
    return /** @type {RowEl | null} */ (this.rows.lastElementChild);
  }

  /** 고쳤는지 비교할 내용 */
  snapshot() {
    return JSON.stringify([
      this.members.map((m) => [m.id, m.emoji, m.name, !!m.other, m.photo ?? '']),
      this.allRows().map((r) => [r.speaker?.id, r.speaker?.emoji, r.speaker?.name, !!r.speaker?.other, r.speaker?.photo ?? '', r.label, textOf(r).value]),
    ]);
  }
}

/** 시트의 멤버 → 화자 @param {import('../../common/members/api.js').Member} m @returns {Speaker} */
const speakerOfMember = (m) => ({ id: m.id, emoji: m.emoji, name: m.ko || m.en });

/** 줄에 보일 이름: 표기 이름이 있으면 그것, 없으면 멤버 이름 @param {RowEl} row */
const displayName = (row) => row.label || row.speaker?.name || '';

/** @param {RowEl} row @returns {HTMLTextAreaElement} */
const textOf = (row) => row.querySelector('.say');

/** 줄의 대사 필드로 포커스를 옮긴다 @param {RowEl} row @param {boolean} [toEnd] 커서를 끝에 둘지 */
function focusText(row, toEnd = false) {
  const ta = textOf(row);
  ta.focus({ preventScroll: true });
  if (toEnd) ta.setSelectionRange(ta.value.length, ta.value.length);
  row.scrollIntoView({ block: 'nearest' });
}

/**
 * 안내문 칸들을 그린다. [키, 설명]은 renderKeyHint로 키 모양을 그리고, 글자만인 것은 그대로 같은 묶음(.key-item)으로 둔다
 * @param {HintPart[]} parts @returns {HTMLElement[]}
 */
function renderHintParts(parts) {
  const box = document.createElement('span');
  return parts.map((part) => {
    if (typeof part === 'string') return Object.assign(document.createElement('span'), { className: 'key-item', textContent: part });
    if (!Array.isArray(part)) {
      const group = Object.assign(document.createElement('span'), { className: 'hint-group' });
      // 키는 이름표 오른쪽 칸 안에서만 줄을 바꾼다 (이름표 아래로 내려가지 않게)
      const keys = Object.assign(document.createElement('span'), { className: 'hint-keys' });
      keys.append(...renderHintParts(part.items));
      group.append(Object.assign(document.createElement('span'), { className: 'hint-label', textContent: part.label }), keys);
      return group;
    }
    renderKeyHint(box, [part]);
    return /** @type {HTMLElement} */ (box.firstElementChild);
  });
}

const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;

/**
 * 이모지 이미지 (twemoji). 2·3개면 글자 크기(1em) 정사각형 안에 왼쪽 아래 → 오른쪽 위 대각선으로 놓는다 (style.css의 .gl, 멤버 피커와 같은 배치).
 * 하나거나 넷 이상이면 그대로 한 줄로 그린다
 * @param {string} emoji
 */
function emojiGlyph(emoji) {
  const parts = segmenter ? Array.from(segmenter.segment(emoji), (x) => x.segment) : [emoji];
  if (parts.length < 2 || parts.length > 3) return twemoji(emoji);
  const box = Object.assign(document.createElement('span'), { className: `gl n${parts.length}` });
  box.setAttribute('aria-label', emoji);
  box.append(...parts.map(twemoji));
  return box;
}

/** 대사 필드 높이를 글 줄 수에 맞춘다 @param {HTMLTextAreaElement} ta */
function fitHeight(ta) {
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight}px`;
}
