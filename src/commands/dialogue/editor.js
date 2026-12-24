import css from './style.css?inline';
import { THEME_CSS, KEY_HINT_CSS, renderKeyHint, stopKeyLeaks } from 'arca-command-client';
import { client } from '../../client.js';
import { twemoji } from '../../ui/twemoji.js';
import { createKeyRouter } from '../../platform/ime-keys.js';
import { error } from '../../platform/log.js';
import { loadPhoto, squareJpeg, search, groupItems, buildIndex, photoGlyph, createMemberPicker } from '../../common/members/api.js';
import { firstEmoji } from './dialogue.js';
import { CropDialog } from './crop.js';

/** 이모지를 고르지 않은 기타 화자의 이모지 */
const OTHER_EMOJI = '👤';
/** 멤버 없이 쓸 때 화자를 정하지 않은 첫 줄의 기타 화자 이름 */
const DEFAULT_OTHER_NAME = '화자';
/** 이번에 고른 사진의 키 앞부분. 콜론이 있어 멤버 아이디와 겹치지 않는다 */
const LOCAL_PHOTO = 'local:';

/** 사진 고르기 버튼의 그림 아이콘 */
const PHOTO_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 3 3 3-3 5 5"/></svg>';

/** 졸업 멤버 포함 버튼의 학사모 아이콘 */
const GRADUATED_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>';

/**
 * 대화문 에디터. 화면 중앙의 대화상자로, Shadow DOM 안에 그린다. 두 단계로 나뉜다.
 *
 * 0단계(선택, 본문에 대화문이 이미 있을 때만): 새로 만들지, 있는 대화문 중 하나를 고칠지 고른다 (choose()).
 *   ↑↓·Tab으로 옮기고 Enter로 고른다. 숫자 키 1~9는 그 번째를 바로 고른다.
 * 1단계(멤버 고르기): 대화에 나올 멤버를 그리드 피커(ui/picker)에서 차례로 고른다.
 *   졸업 멤버는 빠져 있고, 피커 검색창 안의 학사모 버튼(졸업 멤버 포함)을 누르거나 검색창에 `-g`를 치고 Enter로 켜면 함께 나온다. 에디터를 열 때마다 꺼진 채로 시작한다.
 *   피커는 고를 때마다 닫히지 않고 검색어만 비운다. 위치는 열 때 정한 자리에 두고, 칩이 늘어도 따라 움직이지 않는다.
 *   Esc로 피커를 닫고 Enter(`다음`)로 2단계로 간다.
 *   고른 순서가 2단계에서 순환하는 순서다. 칩의 ✕로 뺀다.
 *   멤버를 한 명도 고르지 않아도 2단계로 갈 수 있다. 그때는 기타 화자로만 쓴다: 첫 줄은 `직접 입력…`(리스너 피커)부터 열고,
 *   새 줄은 윗줄의 화자를 그대로 쓴다 (첫 줄을 정하지 않으면 👤 `화자`).
 * 2단계(대사 쓰기): 줄마다 [말하는 멤버 | 대사]. 고른 멤버 목록(칩)은 보이지 않는다 (멤버 필드의 이모지를 누르면 목록이 뜬다).
 * - Shift+← / →: 그 줄의 멤버를 고른 멤버 목록에서 이전 / 다음으로 바꾼다 (끝에서 반대쪽 끝으로).
 *   ←→만 누르면 평소처럼 대사 필드의 커서가 움직인다. 기타 화자 줄에서는 아무것도 바꾸지 않는다
 * - Tab / Shift+Tab: 다음 / 이전 줄의 대사 필드로 (처음·마지막 줄에서는 그대로)
 * - F3: 그 줄의 멤버 선택 목록을 연다 (멤버 필드의 이모지를 누른 것과 같다)
 * - Enter: 아래에 새 줄. 말하는 멤버는 윗줄 멤버의 다음 차례다 (두 사람이면 번갈아). 윗줄이 기타 화자면 그 위의 가장 가까운 멤버 줄을 기준으로 한다
 * - Shift+Enter: 대사 안에서 줄바꿈
 * - ↑↓: 대사의 첫 줄·끝 줄에서 위아래 줄로
 * - Backspace: 빈 대사에서 누르면 그 줄을 지운다
 * - Ctrl+Enter: 본문에 넣기
 * - 멤버 필드의 이모지를 누르면: 화자 목록에서 이 줄의 화자를 고른다 (↑↓·Enter·숫자, Esc로 닫기).
 *   목록은 `멤버`(고른 멤버, 1~9)와 `기타`(이 대화문의 기타 화자 + `직접 입력…`, 0) 두 구역이다.
 * - 기타 화자: 멤버가 아닌 화자(매니저·리스너 등)를 그 줄에만 둔다. `직접 입력…`을 고르면 목록 안에 이모지·이름 칸이 열리고
 *   리스너 피커(격자, 칸마다 리스너 이모지 + 리스너 이름)가 바로 뜬다. 리스너를 고르면 그 이모지(리스너 이모지, 없으면 멤버 이모지)와 이름을 채우고
 *   이름 칸으로 가서 이어서 고친다. 이름은 칸이 비었거나 앞서 고른 리스너 이름 그대로일 때만 바꾼다(직접 쓴 이름은 둔다).
 *   리스너는 리스너 이름·멤버 이름으로 찾는다. 검색창에 이모지를 직접 넣으면 그 이모지만 쓴다. Esc로 닫으면 👤인 채로 이름 칸으로 간다.
 *   이모지 칸을 누르면(Enter) 리스너 피커를 다시 연다.
 *   이모지 대신 사진을 쓸 수도 있다: 이모지 칸 옆의 사진 버튼으로 파일을 고르거나, 칸을 고치는 중에 이미지를 붙여넣는다(Ctrl+V).
 *   고른 사진은 `사진 자르기` 창(crop.js)에서 쓸 부분을 고른다. 취소하면 원래 것을 둔다.
 *   사진은 96×96 JPEG로 잘라 메모리에만 두고, 넣을 때 3단계에서 올린다. 리스너 피커에서 이모지를 고르면 사진을 뺀다.
 *   Tab / Shift+Tab은 이모지 → 사진 → 이름 순서로 돈다.
 *   기타 화자는 멤버 목록·순환에 들지 않는다. 기타 화자 줄의 F2(이름 누르기)는 그 줄의 이모지·사진·이름을 고친다.
 * - 멤버 필드의 이름을 누르거나 F2: 그 줄에만 보일 표기 이름을 고친다 (예: 한 줄만 `페코짱`). 멤버는 그대로라 순환·다시 고치기는 같은 멤버로 된다.
 *   Enter로 정하고 Esc로 그만둔다. 비우고 Enter면 멤버 이름으로 돌아간다. 그 줄의 멤버를 바꾸면 표기 이름도 풀린다.
 * 3단계(사진 올리기, 올릴 사진이 있을 때만): 넣기를 누르면 같은 글에 아직 없는 멤버 사진(프로필 사진을 쓸 때)과 기타 화자에게 고른 사진(설정과 상관없이)을
 *   한 장씩 올리며 사진마다 받는 중(멤버만)·올리는 중·완료·실패를 보인다. 다 올리면 사진을 넣은 대화문을 본문에 넣고 닫는다.
 *   실패하면 Enter·Ctrl+Enter(`다시 시도`)로 실패한 것만 다시 올리고, `이모지로 넣기`로 실패한 사진의 화자는 이모지로 넣는다.
 *   Esc·`대사 고치기`는 올리기를 멈추고 2단계로 돌아간다. 이미 올린 사진은 에디터를 닫을 때까지 기억해 다시 넣을 때 쓴다.
 * 1·2단계는 Esc로 닫는다 (고친 것이 있으면 한 번 더 눌러야 닫힌다).
 *
 * @typedef {import('./dialogue.js').Line} Line
 * @typedef {{ id: string, emoji: string, name: string, other?: boolean, photo?: string }} Speaker  id는 멤버 아이디 (모르면 ''), name은 멤버 이름, other는 기타 화자인지.
 *   photo는 기타 화자의 사진: 이번에 고른 사진의 키(`local:<JPEG의 SHA-256>`) 또는 본문에 이미 있는 이미지 주소
 * @typedef {HTMLDivElement & { speaker?: Speaker, label?: string }} RowEl
 * @typedef {string | [string, string]} HintItem  글자, 또는 [키, 설명]
 * @typedef {HintItem | { label: string, items: HintItem[] }} HintPart  안내문 한 칸, 또는 이름표를 단 묶음  label은 그 줄에만 보일 표기 이름 (없으면 '')
 */
export class DialogueEditor {
  /**
   * @param {object} opts
   * @param {(includeGraduated: boolean) => import('../../common/members/api.js').IndexedItem[]} opts.getIndex 고를 수 있는 멤버 (includeGraduated: 졸업 멤버도 넣을지)
   * @param {() => import('../../common/members/api.js').Member[]} opts.getMembers 모든 멤버 (표기 이름을 비웠을 때 시트 이름을 찾는다)
   * @param {() => import('./presets.js').Preset[]} opts.getPresets 기타 화자 프리셋 (리스너 피커 맨 위 묶음)
   * @param {(id: string) => string} opts.photoOf 멤버 아이디 → 프로필 사진 주소 (쓰지 않거나 없으면 ''). 있으면 이모지 대신 그린다
   * @param {() => Map<string, string>} opts.existingPhotos 같은 글에 이미 올린 사진 (멤버 아이디 → 이미지 주소). 이 멤버들은 올리지 않는다
   * @param {() => boolean} opts.photos 프로필 사진을 쓰는지 (단계 수 표시). 세부 설정이라 열 때마다 바뀔 수 있다
   * @param {(lines: Line[]) => void} opts.onApply 넣을 줄 (사진을 쓰는 줄은 photo에 이미지 주소)
   * @param {() => void} opts.onCancel
   */
  constructor({ getIndex, getMembers, getPresets, photoOf, existingPhotos, photos, onApply, onCancel }) {
    this.getIndexOf = getIndex;
    /** 피커에 졸업 멤버도 보일지 (피커의 버튼으로 바꾼다) */
    this.includeGraduated = false;
    this.getMembers = getMembers;
    this.getPresets = getPresets;
    this.photoOf = photoOf;
    this.existingPhotos = existingPhotos;
    this.photos = photos;
    /** 이번에 열어 둔 동안 올린 사진 (멤버 아이디 또는 고른 사진의 키 → 이미지 주소) @type {Map<string, string>} */
    this.uploaded = new Map();
    /** 이번에 열어 둔 동안 기타 화자에게 고른 사진 (`local:` 키 → 자른 JPEG) @type {Map<string, { blob: Blob, bitmap: ImageBitmap }>} */
    this.customPhotos = new Map();
    /** 사진 파일 창을 연 기타 화자 칸 @type {object | null} */
    this.fileTarget = null;
    /** 3단계에서 넣을 줄 @type {Line[]} */
    this.pendingLines = [];
    /** 3단계 올리기를 멈출 때 @type {AbortController | null} */
    this.uploadCtrl = null;
    this.onApply = onApply;
    this.onCancel = onCancel;
    this.isOpen = false;
    /** @type {'choose' | 'members' | 'lines'} */
    this.stage = 'members';
    /** 대화에 나올 멤버 (고른 순서 = 순환 순서) @type {Speaker[]} */
    this.members = [];
    /** 본문의 대화문을 고치는 중인지 */
    this.editing = false;
    /** 처음 연 내용 (고쳤는지 볼 때) */
    this.initial = '';
    /** Esc를 한 번 눌러 버릴지 묻는 중인지 */
    this.confirmDiscard = false;
    /** 0단계에서 고르면 호출할 함수 (index: 고른 대화문, 새로 만들면 -1) @type {((index: number) => void) | null} */
    this.onChoose = null;

    this.host = document.createElement('div');
    this.host.setAttribute(client.hostAttribute, 'dialogue-editor');
    const root = this.host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${THEME_CSS}${KEY_HINT_CSS}${css}</style>
      <div class="backdrop" hidden>
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="acc-dialogue-title">
          <header class="head">
            <h2 id="acc-dialogue-title" class="title"></h2>
            <span class="step"></span>
            <button type="button" class="close" aria-label="닫기">✕</button>
          </header>
          <div class="choices"></div>
          <section class="members">
            <div class="chips"></div>
            <button type="button" class="add-member">+ 멤버 추가</button>
          </section>
          <div class="rows"></div>
          <div class="uploads" role="list" aria-label="올릴 사진" tabindex="-1"></div>
          <footer class="foot">
            <span class="hint" role="status"></span>
            <button type="button" class="back">멤버 고치기</button>
            <button type="button" class="add-row">줄 추가</button>
            <button type="button" class="skip" hidden>이모지로 넣기</button>
            <button type="button" class="next primary"></button>
          </footer>
        </div>
        <div class="menu" role="listbox" aria-label="이 줄의 화자" hidden></div>
      </div>
      <input type="file" class="photo-file" accept="image/*" hidden>`;
    this.root = root;
    this.backdrop = root.querySelector('.backdrop');
    this.dialog = root.querySelector('.dialog');
    this.title = root.querySelector('.title');
    this.step = root.querySelector('.step');
    this.chips = root.querySelector('.chips');
    this.choices = root.querySelector('.choices');
    this.membersBox = root.querySelector('.members');
    this.menu = /** @type {HTMLElement} */ (root.querySelector('.menu'));
    /** 멤버 목록(menu)을 연 줄 @type {RowEl | null} */
    this.menuRow = null;
    /** 목록의 `기타` 구역에 보인 기타 화자 (data-index 순서) @type {Speaker[]} */
    this.menuOthers = [];
    /**
     * 기타 화자의 이모지·이름 칸 (목록 안의 직접 입력, 또는 줄의 F2 고치기)
     * preset은 프리셋·리스너를 골라 이름 칸에 채운 이름 (그대로면 다른 멤버를 골랐을 때 바꾼다)
     * photo는 고른 사진(Speaker.photo), loading은 처리 중인 사진의 표식, commitAfterLoad는 처리가 끝나면 정할지
     * @type {{ row: RowEl, inMenu: boolean, emoji: string, photo: string, emojiButton: HTMLButtonElement, photoButton: HTMLButtonElement, input: HTMLInputElement, box: HTMLElement | null, preset?: string, loading?: object | null, commitAfterLoad?: boolean } | null}
     */
    this.otherEdit = null;
    /** 이모지 피커에 졸업 멤버도 보일지 */
    this.emojiGraduated = false;
    this.addMemberButton = /** @type {HTMLButtonElement} */ (root.querySelector('.add-member'));
    this.rows = root.querySelector('.rows');
    this.hint = root.querySelector('.hint');
    this.nextButton = /** @type {HTMLButtonElement} */ (root.querySelector('.next'));
    this.backButton = /** @type {HTMLButtonElement} */ (root.querySelector('.back'));
    this.skipButton = /** @type {HTMLButtonElement} */ (root.querySelector('.skip'));
    this.uploads = /** @type {HTMLElement} */ (root.querySelector('.uploads'));
    this.fileInput = /** @type {HTMLInputElement} */ (root.querySelector('.photo-file'));
    /** 고른 사진에서 쓸 부분을 고르는 창 */
    this.crop = new CropDialog(root);
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file && this.otherEdit && this.otherEdit === this.fileTarget) this.useOtherPhoto(file);
    });
    // 기타 화자 칸을 고치는 중에 붙여넣은 이미지는 그 사진으로 쓴다 (사이트 에디터로 새지 않게 여기서 끊는다)
    root.addEventListener('paste', (e) => {
      if (!this.otherEdit) return;
      const file = Array.from(/** @type {ClipboardEvent} */ (e).clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      this.useOtherPhoto(file);
    });

    root.querySelector('.close').addEventListener('click', () => this.cancel());
    this.addMemberButton.addEventListener('click', () => this.openPicker());
    this.backButton.addEventListener('click', () => (this.stage === 'upload' ? this.backToLines() : this.showMembers()));
    root.querySelector('.add-row').addEventListener('click', () => this.addRowAfter(this.lastRow(), true));
    this.skipButton.addEventListener('click', () => this.stage === 'upload' && !this.uploadCtrl && this.finishApply());
    this.nextButton.addEventListener('click', () => {
      if (this.stage === 'members') this.showLines();
      else if (this.stage === 'lines') this.apply();
      else if (this.stage === 'upload') this.runUploads();
    });
    // 바깥(어두운 배경)을 누르면 Esc처럼 닫는다 (고친 것이 있으면 한 번 더)
    this.backdrop.addEventListener('mousedown', (e) => {
      if (e.target !== this.backdrop) return;
      if (this.stage === 'choose') this.cancel();
      else this.escape();
    });
    this.menu.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      if (target.closest('.other-emoji')) {
        this.openEmojiPicker();
        return;
      }
      const item = /** @type {HTMLElement | null} */ (target.closest('.menu-item'));
      if (item) this.pickMenuItem(item);
    });
    root.addEventListener('mousedown', (e) => {
      const t = e.composedPath()[0];
      // 줄에서 기타 화자를 고치는 중에 그 칸 밖을 누르면 친 대로 정한다
      const ed = this.otherEdit;
      if (ed && !ed.inMenu && !(t instanceof Node && ed.row.querySelector('.who').contains(t))) this.commitOther(false);
      // 목록 밖을 누르면 닫는다 (같은 줄의 이모지를 누른 것은 click에서 닫는다)
      if (!this.menuRow) return;
      if (t instanceof Element && (t.closest('.menu') || t.closest('button.pick') === this.menuRow.querySelector('button.pick'))) return;
      this.closeMenu(false);
    });
    this.choices.addEventListener('click', (e) => {
      const choice = /** @type {HTMLElement} */ (e.target).closest('.choice');
      if (choice) this.pickChoice(Number(choice.dataset.index));
    });
    // 피커가 열린 채 칩을 누르면 포커스를 검색창에 그대로 둔다 (누른 칩은 리렌더해져 사라지므로 포커스가 갈 곳을 잃는다)
    this.chips.addEventListener('mousedown', (e) => {
      if (this.picker.mode === 'full' && /** @type {HTMLElement} */ (e.target).closest('.chip')) e.preventDefault();
    });
    this.chips.addEventListener('click', (e) => {
      const chip = /** @type {HTMLElement} */ (e.target).closest('.chip');
      if (!chip || this.stage !== 'members') return;
      this.members.splice(Number(chip.dataset.index), 1);
      // 칩 영역·피커의 스크롤은 그대로 둔다
      const scrollTop = this.membersBox.scrollTop;
      this.renderMembers();
      this.membersBox.scrollTop = scrollTop;
      if (this.picker.mode === 'full') this.refreshCandidates();
    });
    this.rows.addEventListener('click', (e) => {
      const target = /** @type {HTMLElement} */ (e.target);
      const row = /** @type {RowEl | null} */ (target.closest('.row'));
      if (!row) return;
      // 멤버 필드의 이모지는 멤버 선택, 이름은 이 줄의 표기 이름 고치기 (기타 화자 줄은 이모지·이름 고치기)
      if (target.closest('.other-emoji')) this.openEmojiPicker();
      else if (target.closest('button.pick')) {
        if (this.menuRow === row) this.closeMenu(true);
        else this.openMenu(row);
      } else if (target.closest('button.name')) this.startRename(row);
      else if (target.closest('.del')) this.removeRow(row);
    });
    // 기타 화자 줄과 멤버 줄은 쓸 수 있는 키가 달라 줄을 옮길 때마다 안내를 다시 그린다
    this.rows.addEventListener('focusin', (e) => {
      if (this.stage === 'lines' && !this.menuRow && !this.otherEdit && e.target instanceof HTMLTextAreaElement) this.resetHint();
    });
    this.rows.addEventListener('input', (e) => {
      const ta = e.target;
      if (ta instanceof HTMLTextAreaElement) fitHeight(ta);
      this.cancelDiscard();
    });

    this.picker = createMemberPicker(
      {
        name: 'dialogue-picker',
        title: '대화에 넣을 멤버 선택',
        placeholder: '이름·별명·초성·두문자로 검색 · Esc로 고르기 끝',
        emptyText: '일치하는 멤버가 없습니다',
        listHint: () => [],
        photo: (m) => this.photoOf(m.id),
        // 칩을 눌러 멤버를 빼는 동안에는 피커를 닫지 않는다 (뺀 멤버는 스크롤을 그대로 둔 채 목록에 다시 나온다)
        keepOpen: (path) => path.some((el) => el instanceof Element && el.classList.contains('chip')),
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
        // 고를 때마다 닫지 않고 검색어만 비워 이어서 고르게 한다
        // 고른 멤버는 목록에서 빠진다. 검색어가 없었으면 스크롤을 그대로 두고,
        // 커서는 고른 멤버의 다음 멤버(마지막이었으면 이전 멤버)에 둔다
        onPick: (member) => {
          const searched = !!this.picker.input.value.trim();
          const scrollTop = this.picker.body.scrollTop;
          // 검색 결과가 아니라 검색어 없는 목록에서의 자리를 본다 (고른 뒤에는 그 목록으로 돌아간다)
          const at = groupItems(this.available())
            .flatMap((g) => g.results)
            .findIndex((r) => r.item === member);
          this.addMember({ id: member.id, emoji: member.emoji, name: member.ko || member.en });
          this.picker.input.value = '';
          this.showCandidates('');
          if (!searched) this.picker.body.scrollTop = scrollTop;
          // 고른 멤버가 빠져 다음 멤버가 그 자리로 당겨진다
          if (at >= 0) this.picker.setActive(Math.min(at, this.picker.results.length - 1));
        },
        onClose: (reason) => {
          if (!this.isOpen || this.stage !== 'members') return;
          // 바깥을 눌렀으면 누른 곳(칩·버튼)에 맡긴다
          if (reason === 'escape') this.nextButton.focus();
        },
        onQuery: (q) => this.showCandidates(q),
      },
    );

    // 기타 화자의 이모지 피커: 멤버 이모지를 먼저 보이고, 검색창에 넣은 이모지도 쓸 수 있다
    this.emojiPicker = createMemberPicker(
      {
        name: 'dialogue-emoji-picker',
        title: '기타 화자 프리셋·리스너 선택',
        placeholder: '프리셋·리스너·멤버 이름으로 찾기 · 이모지 직접 입력 가능',
        emptyText: '일치하는 프리셋·리스너가 없습니다',
        listHint: () => [],
        toggles: [
          {
            label: '졸업 멤버 포함',
            icon: GRADUATED_ICON,
            flag: 'g',
            get: () => this.emojiGraduated,
            set: (on) => {
              this.emojiGraduated = on;
              this.showEmojiCandidates(this.emojiPicker.input.value);
            },
          },
        ],
      },
      {
        onPick: (item) => {
          this.emojiPicker.close();
          this.pickOtherPreset(item);
        },
        // Esc로 닫으면 이름 칸으로 간다 (고르지 않고 이름만 쓸 때)
        onClose: (reason) => {
          if (reason === 'escape') this.focusOtherName();
        },
        onQuery: (q) => this.showEmojiCandidates(q),
      },
    );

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
   * @param {Line[]} lines 처음 내용. 비었으면 새 대화문(멤버 고르기부터), 있으면 대사 쓰기부터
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
    this.title.textContent = editing ? '대화문 고치기' : '대화문 만들기';
    this.rows.replaceChildren();
    // 고칠 때는 대화문에 나온 멤버를 나온 순서대로 목록으로 삼는다
    this.members = [];
    // 멤버 이름은 시트 이름으로 하고, 줄에 적힌 이름이 그와 다르면 그 줄의 표기 이름으로 본다 (아이디가 없으면 적힌 이름이 멤버 이름)
    // 기타 화자는 멤버 목록에 넣지 않고 그 줄에만 둔다
    const speakerOf = (l) =>
      l.other
        ? { id: '', emoji: l.emoji || OTHER_EMOJI, name: l.name, other: true, ...(l.photo && { photo: l.photo }) }
        : { id: l.id, emoji: l.emoji, name: this.defaultName(l) || l.name };
    for (const l of lines) if (!l.other) this.addMember(speakerOf(l), false);
    let last = null;
    for (const l of lines) {
      const speaker = (!l.other && this.members.find((m) => sameSpeaker(m, speakerOf(l)))) || speakerOf(l);
      last = this.addRowAfter(last, false, speaker, l.text, l.name === speaker.name ? '' : l.name);
    }
    this.backdrop.hidden = false;
    if (lines.length) {
      this.showLines(false);
      focusText(/** @type {RowEl} */ (this.allRows()[focusIndex] ?? last), true);
    } else {
      this.showMembers();
    }
    this.initial = this.snapshot();
  }

  /**
   * 0단계: 본문에 대화문이 이미 있을 때, 새로 만들지 있는 대화문을 고칠지 묻는다.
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
    this.step.textContent = '';
    this.rows.replaceChildren();
    this.members = [];
    this.chips.replaceChildren();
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

  /** 0단계에서 고른다 @param {number} index 고른 대화문 (새로 만들기는 -1) */
  pickChoice(index) {
    const done = this.onChoose;
    this.onChoose = null;
    this.choices.replaceChildren();
    this.isOpen = false;
    done?.(index);
  }

  /** 0단계의 키 @param {KeyboardEvent} e */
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
    this.emojiPicker.close();
    this.otherEdit = null;
    this.crop.close();
    this.backdrop.hidden = true;
    this.rows.replaceChildren();
    this.choices.replaceChildren();
    this.onChoose = null;
    this.menuRow = null;
    this.menu.hidden = true;
    this.menu.replaceChildren();
    this.members = [];
  }

  destroy() {
    this.close();
    this.clearCustomPhotos();
    this.picker.destroy();
    this.emojiPicker.destroy();
    this.releaseKeys();
    this.host.remove();
  }

  cancel() {
    this.close();
    this.onCancel();
  }

  /* ── 1단계: 멤버 고르기 ── */

  showMembers() {
    this.stage = 'members';
    this.dialog.dataset.stage = 'members';
    this.step.textContent = `1/${this.stepCount()} 멤버 고르기`;
    this.nextButton.textContent = '다음';
    this.nextButton.disabled = false; // 멤버 없이도 다음으로 간다 (기타 화자로만 쓴다)
    this.renderMembers();
    this.openPicker();
  }

  /** @param {Speaker} speaker @param {boolean} [render] */
  addMember(speaker, render = true) {
    if (this.members.some((m) => sameSpeaker(m, speaker))) return;
    this.members.push(speaker);
    if (!render) return;
    this.renderMembers();
    // 멤버 영역은 높이가 정해져 있어(피커가 그 아래에 고정) 칩이 넘치면 안에서 스크롤된다. 새로 고른 칩과 `+ 멤버 추가`가 보이게 끝으로 내린다
    if (this.stage === 'members') this.membersBox.scrollTop = this.membersBox.scrollHeight;
  }

  renderMembers() {
    const removable = this.stage === 'members';
    this.chips.replaceChildren(
      ...this.members.map((m, i) => {
        const chip = document.createElement(removable ? 'button' : 'span');
        chip.className = 'chip';
        chip.dataset.index = String(i);
        if (removable) {
          /** @type {HTMLButtonElement} */ (chip).type = 'button';
          chip.title = `${m.name} 빼기`;
        }
        const name = document.createElement('span');
        name.textContent = m.name;
        chip.append(this.glyphOf(m), name);
        if (removable) chip.append(Object.assign(document.createElement('span'), { className: 'x', textContent: '✕' }));
        return chip;
      }),
    );
    this.resetHint();
  }

  /** 피커에서 고를 수 있는 멤버 (졸업 멤버는 버튼을 켰을 때만) */
  getIndex() {
    return this.getIndexOf(this.includeGraduated);
  }

  /** 시트에 있는 멤버 이름 (아이디가 없거나 목록에 없으면 '') @param {Speaker} m */
  defaultName(m) {
    if (!m?.id) return '';
    const member = this.getIndex().find((x) => x.item.id === m.id)?.item ?? this.getMembers().find((x) => x.id === m.id);
    return member ? member.ko || member.en : '';
  }

  openPicker() {
    this.picker.close();
    // 멤버 영역 아래에 띄운다. 고를 때마다 칩이 늘어 `+ 멤버 추가` 버튼이 밀려나도 피커는 그 자리에 둔다
    this.picker.open('full', this.membersBox.getBoundingClientRect(), '');
    this.showCandidates('');
  }

  /** 피커에 보일 멤버: 이미 고른 멤버는 뺀다 */
  available() {
    return this.getIndex().filter(
      ({ item }) => !this.members.some((m) => sameSpeaker(m, { id: item.id, emoji: item.emoji, name: item.ko || item.en })),
    );
  }

  showCandidates(q) {
    const index = this.available();
    if (q.trim()) this.picker.setResults(search(index, q));
    else this.picker.setGroups(groupItems(index));
  }

  /** 피커 후보를 리렌더하되 스크롤과 강조된 멤버는 그대로 둔다 (칩을 빼서 후보가 늘었을 때) */
  refreshCandidates() {
    const scrollTop = this.picker.body.scrollTop;
    const current = this.picker.active >= 0 ? this.picker.results[this.picker.active]?.item : null;
    this.showCandidates(this.picker.input.value);
    this.picker.body.scrollTop = scrollTop;
    const at = current ? this.picker.results.findIndex((r) => r.item === current) : -1;
    if (at >= 0) this.picker.setActive(at, false);
  }

  /** 멤버 목록이 새로 들어오면 열려 있는 피커를 다시 맞춘다 */
  refresh() {
    if (this.picker.mode === 'full') this.showCandidates(this.picker.input.value);
  }

  /* ── 2단계: 대사 쓰기 ── */

  /** @param {boolean} [focus] 처음 줄(없으면 만든다)로 포커스를 옮길지 */
  showLines(focus = true) {
    this.picker.close();
    this.stage = 'lines';
    this.dialog.dataset.stage = 'lines';
    this.step.textContent = `2/${this.stepCount()} 대사 쓰기`;
    this.nextButton.textContent = this.editing ? '바꾸기' : '넣기';
    this.nextButton.disabled = false;
    this.backButton.textContent = '멤버 고치기';
    this.skipButton.hidden = true;
    this.renderMembers();
    if (!focus) return;
    const rows = this.allRows();
    if (rows.length) {
      focusText(rows[rows.length - 1], true);
      return;
    }
    const row = this.addRowAfter(null, true);
    // 멤버가 없으면 첫 줄의 기타 화자부터 정한다
    if (!this.members.length) {
      this.openMenu(row, true);
      this.startOtherInMenu();
    }
  }

  /**
   * 새 줄의 화자. 멤버가 있으면 after와 그 위 줄 가운데 가장 가까운 멤버 줄 멤버의 다음 차례,
   * 없으면 after의 화자 (after도 없으면 기본 기타 화자)
   * @param {RowEl | null} after @returns {Speaker}
   */
  nextSpeaker(after) {
    if (this.members.length) return this.neighbor(memberAbove(after), 1);
    return after?.speaker ?? { id: '', emoji: OTHER_EMOJI, name: DEFAULT_OTHER_NAME, other: true };
  }

  /**
   * after 뒤에 줄을 만든다 (after가 null이면 맨 앞)
   * @param {RowEl | null} after
   * @param {boolean} focus 만든 줄의 대사 필드로 옮겨 갈지
   * @param {Speaker} [speaker] 비우면 nextSpeaker(after)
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
    this.setSpeaker(row, speaker ?? this.nextSpeaker(after), label);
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
    this.updateStep();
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

  /** @param {RowEl} row @param {Speaker} speaker @param {string} [label] 그 줄에만 보일 표기 이름 (멤버를 바꾸면 풀린다) */
  setSpeaker(row, speaker, label = '') {
    row.speaker = speaker;
    row.label = label && label !== speaker.name && !speaker.other ? label : '';
    row.querySelector('.who').classList.toggle('other', !!speaker.other);
    row.querySelector('.glyph').replaceChildren(this.glyphOf(speaker));
    const pick = /** @type {HTMLElement} */ (row.querySelector('button.pick'));
    pick.title = speaker.other ? '이 줄의 화자 고르기 (F3)' : '이 줄의 화자 고르기 (F3) · 대사 칸에서 Shift+← / →로도 바꾼다';
    const name = /** @type {HTMLElement} */ (row.querySelector('button.name'));
    name.textContent = displayName(row);
    name.classList.toggle('custom', !!row.label);
    if (speaker.other) name.title = `기타 화자 ${speaker.name} · 눌러서 고치기 (F2)`;
    else name.title = row.label ? `${speaker.name} (이 줄만 '${row.label}') · 눌러서 바꾸기 (F2)` : '이 줄의 표기 이름 바꾸기 (F2)';
    this.updateStep();
  }

  /** 줄의 표기 이름 필드를 연다 @param {RowEl} row */
  startRename(row) {
    if (!row.speaker || row.querySelector('.name-input')) return;
    if (row.speaker.other) {
      this.startOtherInRow(row);
      return;
    }
    this.closeMenu(false);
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
   * 줄의 화자 목록을 이모지 아래에 연다. `멤버`(고른 멤버)와 `기타`(이 대화문의 기타 화자 + 직접 입력) 구역
   * @param {RowEl} row @param {boolean} [focusAdd] `직접 입력…`에 포커스를 둘지 (아니면 지금 화자)
   */
  openMenu(row, focusAdd = false) {
    this.closeMenu(false);
    this.menuRow = row;
    this.menuOthers = this.otherSpeakers();
    const selected = (s) => !!row.speaker && sameSpeaker(s, row.speaker);
    /** @param {'member' | 'other' | 'add'} kind @param {number} i @param {Node} glyphNode @param {string} label @param {boolean} on @param {string} key */
    const item = (kind, i, glyphNode, label, on, key) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = kind === 'add' ? 'menu-item add' : 'menu-item';
      button.dataset.kind = kind;
      button.dataset.index = String(i);
      button.setAttribute('role', 'option');
      if (on) button.setAttribute('aria-selected', 'true');
      const glyph = Object.assign(document.createElement('span'), { className: 'glyph' });
      glyph.append(glyphNode);
      const name = Object.assign(document.createElement('span'), { className: 'label', textContent: label, title: label });
      const check = Object.assign(document.createElement('span'), { className: 'check', textContent: on ? '✓' : '' });
      button.append(glyph, name, check, Object.assign(document.createElement('span'), { className: 'key', textContent: key }));
      return button;
    };
    const title = (text) => Object.assign(document.createElement('div'), { className: 'menu-title', textContent: text });
    // 고른 멤버가 없으면 `멤버` 구역을 빼고 `기타`만 보인다
    const memberPart = this.members.length
      ? [
          title('멤버'),
          ...this.members.map((m, i) => item('member', i, this.glyphOf(m), m.name, selected(m), i < 9 ? String(i + 1) : '')),
          Object.assign(document.createElement('div'), { className: 'menu-sep' }),
        ]
      : [];
    this.menu.replaceChildren(
      ...memberPart,
      title('기타'),
      ...this.menuOthers.map((o, i) => item('other', i, this.glyphOf(o), o.name, selected(o), '')),
      item('add', -1, document.createTextNode('＋'), '직접 입력…', false, '0'),
    );
    this.menu.hidden = false;
    this.placeMenu();
    const items = /** @type {HTMLElement[]} */ (Array.from(this.menu.querySelectorAll('.menu-item')));
    (focusAdd ? items[items.length - 1] : (items.find((x) => x.hasAttribute('aria-selected')) ?? items[0]))?.focus();
    this.showHint([['↑↓', '옮기기'], ['Enter', '고르기'], ...(this.members.length ? [['1~9', '멤버 바로 고르기']] : []), ['0', '직접 입력'], ['Esc', '닫기']]);
  }

  /** 목록을 이모지 버튼 바로 아래에 둔다 (아래 공간이 없으면 위). 대화상자에 잘리지 않게 대화상자 밖(화면 기준)에 띄운다 */
  placeMenu() {
    const row = this.menuRow;
    if (!row) return;
    const anchor = row.querySelector('button.pick').getBoundingClientRect();
    const margin = 8;
    const h = this.menu.offsetHeight;
    let top = anchor.bottom + 2;
    if (top + h > innerHeight - margin) top = Math.max(margin, anchor.top - h - 2);
    this.menu.style.left = `${Math.min(anchor.left, innerWidth - this.menu.offsetWidth - margin)}px`;
    this.menu.style.top = `${top}px`;
  }

  /** 줄에 나온 기타 화자 (처음 나온 줄 순서, 같은 화자는 한 번) @returns {Speaker[]} */
  otherSpeakers() {
    /** @type {Speaker[]} */
    const list = [];
    for (const r of this.allRows()) {
      const s = r.speaker;
      if (s?.other && !list.some((x) => sameSpeaker(x, s))) list.push(s);
    }
    return list;
  }

  /** 목록에서 누른 항목 @param {HTMLElement} item */
  pickMenuItem(item) {
    const i = Number(item.dataset.index);
    if (item.dataset.kind === 'add') this.startOtherInMenu();
    else if (item.dataset.kind === 'other') this.pickSpeaker(this.menuOthers[i]);
    else this.pickMenu(i);
  }

  /** 멤버 선택 목록을 닫는다 @param {boolean} refocus 그 줄의 대사 필드로 포커스를 돌려줄지 */
  closeMenu(refocus) {
    const row = this.menuRow;
    if (!row) return;
    if (this.otherEdit?.inMenu) this.endOtherEdit();
    this.menuRow = null;
    this.menu.hidden = true;
    this.menu.replaceChildren();
    if (refocus && row.isConnected) focusText(row, true);
    // 안내는 포커스를 옮긴 뒤에 그린다 (포커스가 간 줄이 기타 화자인지에 따라 키가 다르다)
    this.resetHint();
  }

  /** 목록에서 고른 멤버로 그 줄의 멤버를 바꾼다 @param {number} index */
  pickMenu(index) {
    this.pickSpeaker(this.members[index]);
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

  /** 멤버 선택 목록의 키 @param {KeyboardEvent} e */
  handleMenuKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const items = /** @type {HTMLElement[]} */ (Array.from(this.menu.querySelectorAll('.menu-item')));
    const i = items.indexOf(/** @type {HTMLElement} */ (this.root.activeElement));
    const move = (step) => items[(Math.max(i, 0) + step + items.length) % items.length]?.focus();
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) move(1);
    else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) move(-1);
    else if (e.key === 'Enter' || e.key === ' ') items[Math.max(i, 0)] && this.pickMenuItem(items[Math.max(i, 0)]);
    else if (/^[1-9]$/.test(e.key)) this.pickMenu(Number(e.key) - 1);
    else if (e.key === '0') this.startOtherInMenu();
    else if (e.key === 'Escape') this.closeMenu(true);
    else return;
    e.preventDefault();
  }

  /** 줄의 멤버를 멤버 목록에서 다음(back이면 이전)으로 바꾼다 @param {RowEl} row @param {boolean} back */
  cycleSpeaker(row, back) {
    if (row.speaker?.other || !this.members.length) return; // 기타 화자는 순환하지 않는다 (F2로만 고친다)
    this.setSpeaker(row, this.neighbor(row.speaker ?? null, back ? -1 : 1));
    this.cancelDiscard();
  }

  /**
   * 멤버 목록에서 speaker의 다음(step 1)·이전(-1) 멤버. 끝에서 반대쪽 끝으로 돈다.
   * speaker가 없거나 목록에 없으면(멤버 고치기에서 뺐으면) 첫 멤버
   * @param {Speaker | null} speaker @param {number} step
   */
  neighbor(speaker, step) {
    const n = this.members.length;
    const i = speaker ? this.members.findIndex((m) => sameSpeaker(m, speaker)) : -1;
    if (i < 0) return this.members[0];
    return this.members[(i + step + n) % n];
  }

  /* ── 기타 화자 ── */

  /**
   * 기타 화자의 이모지 버튼, 사진 버튼, 이름 칸. 사진이 있으면 이모지 버튼에 사진을 보인다
   * @param {string} emoji @param {string} name @param {string} inputClass @param {string} [photo]
   */
  buildOtherFields(emoji, name, inputClass, photo = '') {
    const emojiButton = document.createElement('button');
    emojiButton.type = 'button';
    emojiButton.className = 'other-emoji';
    emojiButton.title = '이모지 고르기 (Enter)';
    emojiButton.setAttribute('aria-label', '기타 화자 이모지 고르기');
    emojiButton.append(this.glyphOf({ id: '', emoji, name, photo }));
    const photoButton = document.createElement('button');
    photoButton.type = 'button';
    photoButton.className = 'other-photo';
    photoButton.title = '사진 고르기 (이름 칸에서 Ctrl+V로 붙여넣기)';
    photoButton.setAttribute('aria-label', '기타 화자 사진 고르기');
    photoButton.innerHTML = PHOTO_ICON;
    photoButton.addEventListener('click', () => this.openPhotoFile());
    const input = document.createElement('input');
    input.className = inputClass;
    input.value = name;
    input.placeholder = name || '이름';
    input.setAttribute('aria-label', '기타 화자 이름');
    input.spellcheck = false;
    return { emojiButton, photoButton, input };
  }

  /** 목록의 `직접 입력…` 자리에 이모지·이름 칸을 연다 */
  startOtherInMenu() {
    const row = this.menuRow;
    if (!row || this.otherEdit) return;
    const add = this.menu.querySelector('.menu-item.add');
    const { emojiButton, photoButton, input } = this.buildOtherFields(OTHER_EMOJI, '', 'other-name');
    const box = Object.assign(document.createElement('div'), { className: 'other-form' });
    const fields = Object.assign(document.createElement('div'), { className: 'other-fields' });
    fields.append(emojiButton, photoButton, input);
    box.append(fields, Object.assign(document.createElement('div'), { className: 'other-note', textContent: '이모지 또는 사진을 고르세요 · Ctrl+V로 사진 붙여넣기' }));
    add?.replaceWith(box);
    this.otherEdit = { row, inMenu: true, emoji: OTHER_EMOJI, photo: '', emojiButton, photoButton, input, box };
    this.placeMenu();
    input.focus();
    this.showOtherHint();
    // 리스너 격자 피커를 먼저 띄운다. 고르면(또는 Esc면) 이름 칸으로 이어진다
    this.openEmojiPicker();
  }

  /** 기타 화자 줄의 이모지·이름을 그 줄의 화자 칸에서 고친다 (F2) @param {RowEl} row */
  startOtherInRow(row) {
    const speaker = row.speaker;
    if (!speaker?.other || this.otherEdit) return;
    this.closeMenu(false);
    const who = /** @type {HTMLElement} */ (row.querySelector('.who'));
    const pick = /** @type {HTMLElement} */ (who.querySelector('button.pick'));
    const nameButton = /** @type {HTMLElement} */ (who.querySelector('button.name'));
    const { emojiButton, photoButton, input } = this.buildOtherFields(speaker.emoji, speaker.name, 'name-input', speaker.photo);
    const icons = Object.assign(document.createElement('span'), { className: 'edit-icons' });
    icons.append(emojiButton, photoButton);
    pick.hidden = true;
    nameButton.hidden = true;
    pick.before(icons);
    nameButton.after(input);
    who.classList.add('editing');
    // 지금 이름이 프리셋이나 어느 멤버의 리스너 이름이면 골라서 채운 것으로 보아, 다른 것을 고르면 이름도 바꾼다
    const picked = this.getPresets().some((p) => p.name === speaker.name) || this.getMembers().some((m) => m.fans?.includes(speaker.name));
    const preset = picked ? speaker.name : undefined;
    this.otherEdit = { row, inMenu: false, emoji: speaker.emoji, photo: speaker.photo ?? '', emojiButton, photoButton, input, box: null, preset };
    input.focus();
    input.select();
    this.showOtherHint();
  }

  showOtherHint() {
    const inMenu = !!this.otherEdit?.inMenu;
    this.showHint([inMenu ? '기타 화자 · 이 줄만' : '기타 화자 고치기', ['Enter', '정하기'], ['Ctrl+V', '사진 붙여넣기'], ['Tab', '칸 이동'], ['Esc', inMenu ? '목록으로' : '그만두기']]);
  }

  /** 기타 화자 칸을 닫는다 (정하지 않는다) */
  endOtherEdit() {
    const ed = this.otherEdit;
    if (!ed) return;
    this.otherEdit = null;
    this.emojiPicker.close();
    this.crop.close();
    if (ed.inMenu) {
      ed.box?.remove();
      return;
    }
    ed.emojiButton.parentElement?.remove(); // 이모지·사진 버튼을 묶은 .edit-icons
    ed.input.remove();
    const who = ed.row.querySelector('.who');
    who?.classList.remove('editing');
    who?.querySelectorAll('[hidden]').forEach((el) => (/** @type {HTMLElement} */ (el).hidden = false));
    this.resetHint();
  }

  /** 기타 화자 칸에 친 대로 그 줄의 화자를 정한다 @param {boolean} [refocus] 그 줄의 대사 필드로 포커스를 돌려줄지 */
  commitOther(refocus = true) {
    const ed = this.otherEdit;
    if (!ed) return;
    // 줄에서 고칠 때 이름을 비우면 원래 이름을 둔다
    const name = ed.input.value.trim() || (ed.inMenu ? '' : (ed.row.speaker?.name ?? ''));
    if (!name) {
      this.showHint('기타 화자 이름을 써 주세요', true);
      ed.input.focus();
      return;
    }
    // 사진을 처리하는 중에 정하면 사진이 빠지므로 기다린다. 칸 밖을 눌렀으면 칸을 둔 채 처리가 끝난 뒤 정한다
    if (ed.loading) {
      if (refocus) this.showHint('사진을 처리하는 중입니다. 잠시 뒤에 다시 정해 주세요', true);
      else ed.commitAfterLoad = true;
      return;
    }
    /** @type {Speaker} */
    const speaker = { id: '', emoji: ed.emoji || OTHER_EMOJI, name, other: true, ...(ed.photo && { photo: ed.photo }) };
    const changed = !ed.row.speaker || !sameSpeaker(ed.row.speaker, speaker);
    this.endOtherEdit();
    if (changed) {
      this.setSpeaker(ed.row, speaker);
      this.cancelDiscard();
    }
    if (ed.inMenu) this.closeMenu(refocus);
    else if (refocus && ed.row.isConnected) focusText(ed.row, true);
    this.resetHint();
  }

  /** 목록 안의 직접 입력을 그만두고 목록으로 돌아간다 */
  backToMenu() {
    const row = this.otherEdit?.row;
    this.endOtherEdit();
    if (row) this.openMenu(row, true);
  }

  /** 기타 화자 칸의 키 @param {KeyboardEvent} e */
  handleOtherKey(e) {
    const ed = this.otherEdit;
    if (!ed || e.isComposing || e.keyCode === 229) return;
    const target = e.composedPath()[0];
    if (e.key === 'Escape') {
      if (ed.inMenu) this.backToMenu();
      else {
        this.endOtherEdit();
        focusText(ed.row, true);
      }
    } else if (e.key === 'Tab') {
      const order = [ed.emojiButton, ed.photoButton, ed.input];
      const i = order.indexOf(/** @type {any} */ (target));
      order[i < 0 ? 2 : (i + (e.shiftKey ? 2 : 1)) % 3].focus();
    } else if (e.key === 'Enter' && target === ed.photoButton && !(e.ctrlKey || e.metaKey)) {
      this.openPhotoFile();
    } else if (e.key === ' ' && target === ed.photoButton) {
      this.openPhotoFile();
    } else if (e.key === 'Enter' && target === ed.emojiButton && !(e.ctrlKey || e.metaKey)) {
      this.openEmojiPicker();
    } else if (e.key === ' ' && target === ed.emojiButton) {
      this.openEmojiPicker();
    } else if (e.key === 'Enter') {
      this.commitOther();
    } else return;
    e.preventDefault();
  }

  /** 기타 화자의 이모지 피커를 이모지 버튼 아래에 연다 */
  openEmojiPicker() {
    const ed = this.otherEdit;
    if (!ed) return;
    this.emojiGraduated = false;
    this.emojiPicker.close();
    this.emojiPicker.open('full', ed.emojiButton.getBoundingClientRect(), '');
    this.showEmojiCandidates('');
  }

  /**
   * 리스너 피커 후보: 검색어에 이모지가 있으면 그 이모지, 아니면 프리셋·리스너 (검색어가 없으면 프리셋 묶음 + 기수·유닛 그룹 + 기본 아이콘)
   * @param {string} q
   */
  showEmojiCandidates(q) {
    const raw = firstEmoji(q);
    if (raw) {
      this.emojiPicker.setResults([{ item: { emoji: raw }, name: '이 이모지 쓰기', label: `${raw} 이 이모지 쓰기` }]);
      return;
    }
    const presets = this.presetIndex();
    const listeners = this.listenerIndex();
    if (q.trim()) this.emojiPicker.setResults(search([...presets, ...listeners], q));
    else {
      const fallback = { item: { emoji: OTHER_EMOJI }, name: '기본 아이콘', label: `${OTHER_EMOJI} 기본 아이콘` };
      const top = presets.length ? [{ name: '프리셋', results: search(presets, '') }] : [];
      this.emojiPicker.setGroups([...top, ...groupItems(listeners), { name: '기본', results: [fallback] }]);
    }
  }

  /**
   * 리스너 피커의 프리셋 후보 (시트 'emoji presets'). 리스너 칸과 같은 모양으로 만들어 고르면 이름 칸에 프리셋 이름이 들어간다
   * (fans에 이름을 둔다. pickOtherPreset이 fans[0]을 이름으로 쓴다). 이모지가 없으면 기본 아이콘
   */
  presetIndex() {
    return buildIndex(
      this.getPresets().map((p) => ({ ko: p.name, en: '', aliases: p.aliases, units: [], emoji: p.emoji || OTHER_EMOJI, fans: [p.name] })),
    );
  }

  /**
   * 리스너 피커의 후보. 리스너 이름이 있는 멤버마다 대표 리스너 하나를 한 칸으로 만든다
   * (칸 이름은 리스너 이름, 이모지는 리스너 이모지·없으면 멤버 이모지). 멤버 이름·별명과 다른 리스너 이름으로도 찾는다.
   * 이름·이모지가 같은 리스너(후와와·모코코의 러피언즈)는 한 칸으로 합친다. 졸업 멤버는 버튼(-g)을 켰을 때만
   */
  listenerIndex() {
    /** @type {Map<string, { ko: string, en: string, aliases: string[], units: string[], emoji: string, fans: string[] }>} */
    const listeners = new Map();
    for (const { item: m } of this.getIndexOf(this.emojiGraduated)) {
      const [fan, ...rest] = m.fans ?? [];
      if (!fan) continue;
      const emoji = m.fansEmoji || m.emoji;
      const names = [...rest, m.ko, m.en, ...m.aliases].filter(Boolean);
      const key = `${fan}\n${emoji}`;
      const same = listeners.get(key);
      if (same) same.aliases.push(...names.filter((n) => !same.aliases.includes(n)));
      else listeners.set(key, { ko: fan, en: '', aliases: names, units: m.units, emoji, fans: [fan] });
    }
    return buildIndex([...listeners.values()]);
  }

  /** 기타 화자 칸의 이름 칸으로 가서 고치게 한다 (글자를 모두 골라 둔다) */
  focusOtherName() {
    const input = this.otherEdit?.input;
    if (!input) return;
    input.focus();
    input.select();
  }

  /**
   * 리스너 피커에서 고른 것을 기타 화자 칸에 둔다. 프리셋·리스너면 그 이모지와 이름, 이모지(직접 넣은 것·기본 아이콘)면 이모지만
   * @param {{ emoji: string, fans?: string[] }} item
   */
  pickOtherPreset(item) {
    const ed = this.otherEdit;
    if (!ed) return;
    const fan = item.fans?.[0] ?? '';
    // 이름 칸이 비었거나 앞서 프리셋으로 채운 그대로일 때만 바꾼다 (직접 쓴 이름은 두고, 리스너가 없는 멤버면 이모지만)
    const current = ed.input.value.trim();
    if (fan && (!current || current === ed.preset)) {
      ed.input.value = fan;
      ed.preset = fan;
    }
    this.setOtherEmoji(item.emoji);
  }

  /** 기타 화자에게 쓸 사진 파일을 고르는 창을 연다 */
  openPhotoFile() {
    if (!this.otherEdit) return;
    this.emojiPicker.close();
    this.fileTarget = this.otherEdit;
    this.fileInput.value = ''; // 같은 파일을 다시 골라도 change가 나게
    this.fileInput.click();
  }

  /**
   * 자르기 창에서 고른 부분을 정사각형 JPEG로 줄여 기타 화자 칸의 사진으로 둔다.
   * 취소하면 원래 것을 둔다. 처리하는 사이에 칸이 닫혔거나 다른 사진·이모지를 골랐으면 버린다
   * @param {Blob} file
   */
  async useOtherPhoto(file) {
    const ed = this.otherEdit;
    if (!ed) return;
    const token = {};
    ed.loading = token;
    ed.commitAfterLoad = false;
    const stale = () => this.otherEdit !== ed || ed.loading !== token;
    // 앞의 사진을 자르는 중이면 새 사진으로 갈아탄다
    if (this.crop.isOpen) {
      this.crop.close();
      ed.input.focus();
    }
    let key;
    /** @type {ImageBitmap | undefined} */
    let source;
    try {
      source = await createImageBitmap(file);
      if (stale()) return;
      this.emojiPicker.close();
      const back = /** @type {HTMLElement | null} */ (this.root.activeElement);
      const area = await this.crop.open(source);
      if (stale()) return;
      if (!area) {
        // 칸 밖을 눌러 두었어도 자동으로 정하지 않고 칸을 연 채로 둔다
        ed.loading = null;
        ed.commitAfterLoad = false;
        ed.input.focus();
        this.showOtherHint();
        return;
      }
      // 창이 닫히며 포커스가 페이지로 빠지지 않게 한다. 칸 밖을 눌러 두었으면 누른 곳으로 돌아간다
      (ed.commitAfterLoad && back?.isConnected ? back : ed.input).focus();
      const blob = await squareJpeg(source, area);
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
      key = LOCAL_PHOTO + Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
      if (stale()) return;
      if (!this.customPhotos.has(key)) {
        const bitmap = await createImageBitmap(blob);
        if (stale() || this.customPhotos.has(key)) bitmap.close();
        else this.customPhotos.set(key, { blob, bitmap });
        if (stale()) return;
      }
    } catch (e) {
      error('기타 화자 사진을 열지 못했다', e);
      if (stale()) return;
      ed.loading = null;
      ed.commitAfterLoad = false;
      this.showHint('이미지를 열지 못했습니다', true);
      return;
    } finally {
      source?.close();
    }
    ed.loading = null;
    ed.photo = key;
    ed.emojiButton.replaceChildren(this.glyphOf({ id: '', emoji: ed.emoji, name: '', photo: key }));
    if (ed.commitAfterLoad) {
      this.commitOther(false);
      // 자르기 창을 거치며 포커스를 둘 곳이 없어졌으면 그 줄의 대사 필드로
      if (!this.root.activeElement && ed.row.isConnected) focusText(ed.row, true);
      return;
    }
    this.showOtherHint();
    this.focusOtherName();
  }

  /** 기타 화자 칸의 이모지를 바꾸고(고른 사진은 뺀다) 이름 칸으로 간다 @param {string} emoji */
  setOtherEmoji(emoji) {
    const ed = this.otherEdit;
    if (!ed || !emoji) return;
    ed.emoji = emoji;
    ed.photo = '';
    ed.loading = null; // 처리 중인 사진은 버린다
    ed.emojiButton.replaceChildren(emojiGlyph(emoji));
    this.focusOtherName();
  }

  apply() {
    if (this.stage !== 'lines') return;
    if (this.otherEdit?.loading) {
      this.showHint('사진을 처리하는 중입니다. 잠시 뒤에 다시 넣어 주세요', true);
      return;
    }
    /** @type {Line[]} */
    const lines = [];
    for (const row of this.allRows()) {
      const text = textOf(row).value.replace(/\s+$/, '');
      if (text.trim() && row.speaker) lines.push({ ...row.speaker, name: displayName(row), text }); // 대사가 빈 줄은 넣지 않는다
    }
    if (!lines.length) {
      this.showHint('대사를 한 줄 이상 써 주세요', true);
      return;
    }
    this.pendingLines = lines;
    this.reuse = this.existingPhotos();
    if (this.photosToUpload().length) this.showUploads();
    else this.finishApply();
  }

  /** 단계 수 (프로필 사진을 쓰거나 줄에 고른 사진이 있으면 사진 올리기까지 3단계) */
  stepCount() {
    return this.photos() || this.allRows().some((r) => r.speaker?.photo?.startsWith(LOCAL_PHOTO)) ? 3 : 2;
  }

  /** 대사 쓰기 중에 화자가 바뀌면 단계 표시를 맞춘다 */
  updateStep() {
    if (this.stage === 'lines') this.step.textContent = `2/${this.stepCount()} 대사 쓰기`;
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

  /* ── 3단계: 사진 올리기 ── */

  showUploads() {
    this.stage = 'upload';
    this.dialog.dataset.stage = 'upload';
    this.step.textContent = `3/${this.stepCount()} 사진 올리기`;
    this.backButton.textContent = '대사 고치기';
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

  /** 3단계의 사진마다 상태 @param {HTMLElement} item @param {'wait' | 'fetch' | 'upload' | 'done' | 'fail'} state @param {string} [why] */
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

  /** 3단계를 그만두고 대사 쓰기로 돌아간다 (올리던 것은 멈춘다. 이미 올린 사진은 기억해 둔다) */
  backToLines() {
    this.uploadCtrl?.abort();
    this.uploadCtrl = null;
    this.uploads.replaceChildren();
    this.showLines(false);
    this.resetHint();
    const rows = this.allRows();
    if (rows.length) focusText(rows[rows.length - 1], true);
  }

  /* ── 키 ── */

  /** @param {KeyboardEvent} e */
  onKeyDown(e) {
    if (!this.isOpen) return;
    // 자르기 창이 열려 있으면 모든 키는 그 창의 것이다
    if (this.crop.isOpen) {
      this.crop.handleKey(e);
      return;
    }
    if (this.picker.isOpen || this.emojiPicker.isOpen) return;
    if (this.stage === 'choose') {
      this.handleChooseKey(e);
      return;
    }
    if (this.stage === 'upload') {
      this.handleUploadKey(e);
      return;
    }
    if (this.otherEdit) {
      this.handleOtherKey(e);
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
      if (this.stage === 'members') this.showLines();
      else this.apply();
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
        this.openMenu(/** @type {RowEl} */ (target.closest('.row')));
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

  /** 3단계의 키: Esc는 대사 쓰기로, Ctrl+Enter는 다시 시도, 버튼의 Enter·Space는 누르기, Tab은 대화상자 안에서 돈다 @param {KeyboardEvent} e */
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
    // Shift+←→는 텍스트를 선택하지 않고 그 줄의 멤버를 바꾼다 (기타 화자 줄은 바꾸지 않는다)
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
    if (this.stage === 'members') {
      this.showHint(this.members.length ? [`${this.members.length}명 골랐습니다`, '칩을 누르면 빼기', ['Enter', '다음']] : ['대화에 넣을 멤버를 고르세요', '고르지 않고 다음으로 가면 기타 화자로만 씁니다']);
    } else if (this.stage === 'upload') {
      this.showHint(
        this.uploadCtrl
          ? ['같은 글에 없는 사진을 올리는 중입니다', ['Esc', '멈추고 대사 고치기']]
          : ['올리지 못한 사진이 있습니다', ['Ctrl+Enter', '다시 시도'], ['Esc', '대사 고치기']],
        !this.uploadCtrl,
      );
    } else {
      // 포커스가 있는 줄이 기타 화자면 순환 키 대신 고치기 키를 보인다
      const active = this.root.activeElement;
      const row = /** @type {RowEl | null} */ (active instanceof HTMLElement ? active.closest('.row') : null);
      // 줄의 화자를 고치는 키와 대사를 쓰는 키를 묶음으로 나눠 보인다
      this.showHint([
        {
          label: '화자',
          items: row?.speaker?.other
            ? [['F2', '기타 화자 고치기'], ['F3', '화자 목록']]
            : [...(this.members.length ? [['Shift+←→', '멤버 바꾸기']] : []), ['F3', '화자 목록'], ['F2', '이름 고치기']],
        },
        {
          label: '대사',
          items: [['Tab', '줄 이동'], ['Enter', '새 줄'], ['Shift+Enter', '줄바꿈'], ['Ctrl+Enter', this.nextButton.textContent]],
        },
      ]);
    }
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
      this.members.map((m) => [m.id, m.emoji, m.name]),
      this.allRows().map((r) => [r.speaker?.id, r.speaker?.emoji, r.speaker?.name, !!r.speaker?.other, r.speaker?.photo ?? '', r.label, textOf(r).value]),
    ]);
  }
}

/** 비교할 사진. 이미지 주소의 조회 키(expires·key)는 같은 사진이라도 다를 수 있어 뺀다 @param {Speaker} s */
const photoPath = (s) => (s.photo ?? '').split('?')[0];

/** 같은 화자인지. 기타 화자와 멤버는 다르고, 둘 다 아이디가 있으면 아이디로, 아니면 이모지·이름(기타 화자는 사진도)으로 본다 @param {Speaker} a @param {Speaker} b */
const sameSpeaker = (a, b) =>
  !!a.other === !!b.other &&
  (a.id && b.id ? a.id === b.id : a.emoji === b.emoji && a.name === b.name && (!a.other || photoPath(a) === photoPath(b)));

/** row와 그 위 줄 가운데 가장 가까운 멤버 줄의 멤버 (기타 화자 줄은 건너뛴다). 없으면 null @param {RowEl | null} row */
function memberAbove(row) {
  for (let r = row; r; r = /** @type {RowEl | null} */ (r.previousElementSibling)) {
    if (r.speaker && !r.speaker.other) return r.speaker;
  }
  return null;
}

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
