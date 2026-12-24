import { error } from '../../platform/log.js';
import { squareJpeg, search, groupItems, buildIndex, createMemberPicker } from '../../common/members/api.js';
import { LOCAL_PHOTO, OTHER_EMOJI, splitName, emojiOfName } from './speakers.js';

/** 사진 버튼의 반투명 카메라 아이콘 */
const CAMERA_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>';

/** 졸업 멤버 포함 버튼의 학사모 아이콘 */
export const GRADUATED_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>';

/**
 * 피커 안(slots)에 그리는 화자 이미지. editor.js의 emojiGlyph·customGlyph가 만드는 요소는 에디터 스타일(style.css)을 쓰지 못하므로 여기서 다시 정한다
 */
export const SLOT_GLYPH_CSS = `
.spk { display: inline-block; line-height: 1; }
.spk .twemoji svg { display: block; width: 1em; height: 1em; }
.spk > .twemoji { display: inline-block; vertical-align: -0.125em; }
.spk .gl { display: inline-block; width: 1em; height: 1em; }
.spk .gl.n2 > span { font-size: 0.6em; }
.spk .gl.n3 > span { font-size: 0.44em; }
.spk .photo { width: 1.15em; height: 1.15em; vertical-align: -0.15em; }
.spk .photo img { display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
`;

const CSS = `${SLOT_GLYPH_CSS}
.o-title { padding: 0 2px 6px; font-size: 12px; font-weight: 600; }
.o-icon-box { position: relative; flex: none; }
.o-icon {
  display: grid; place-items: center; box-sizing: border-box; width: 38px; height: 32px; padding: 0;
  border: 1px dashed var(--acc-sub); border-radius: 6px; background: none; color: var(--acc-fg); font-size: 22px; cursor: pointer; outline: none;
}
.o-icon > * { grid-area: 1 / 1; }
.o-cam { display: grid; opacity: 0.4; }
.o-cam svg { width: 20px; height: 20px; }
.o-icon.has .o-cam { opacity: 0; }
.o-icon:hover, .o-icon:focus-visible { border-color: var(--acc-active); background: var(--acc-hover); }
.o-icon:hover .o-cam, .o-icon:focus-visible .o-cam { opacity: 0.9; }
.o-icon.has:hover .spk, .o-icon.has:focus-visible .spk { opacity: 0.25; }
.o-clear {
  position: absolute; top: -6px; right: -6px; width: 16px; height: 16px; padding: 0; border: 1px solid var(--acc-border); border-radius: 50%;
  background: var(--acc-bg); color: var(--acc-sub); font: 9px/1 system-ui, sans-serif; cursor: pointer;
}
.o-clear[hidden], .o-all[hidden], .o-note[hidden] { display: none; }
.o-ok {
  flex: none; height: 32px; padding: 0 10px; border: 1px solid var(--acc-border); border-radius: 6px;
  background: var(--acc-bg); color: inherit; font: inherit; cursor: pointer; outline: none;
}
.o-ok:hover, .o-ok:focus-visible { border-color: var(--acc-active); background: var(--acc-hover); }
.o-all { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; font-size: 12px; }
.o-all input:focus-visible { outline: 2px solid var(--acc-active); }
.o-note { padding: 0 2px 6px; color: var(--acc-sub); font-size: 12px; }
`;

/**
 * @typedef {import('./speakers.js').Speaker} Speaker
 * @typedef {'menu' | 'picker' | 'text'} From  창을 연 곳: 화자 목록, 멤버 피커, 대사 칸(F2·이름 누르기)
 * @typedef {object} Session
 * @property {Speaker | null} old  고치는 화자 (추가면 null)
 * @property {number} count        old를 쓰는 줄 수
 * @property {From} from
 * @property {string} emoji        고른 아이콘 (없으면 '')
 * @property {string} photo        고른 사진 (Speaker.photo, 없으면 '')
 * @property {boolean} typed       이름 칸을 쳤는지 (치기 전에는 후보를 모두 보인다)
 * @property {boolean} none        친 이름과 맞는 후보가 없는지 (모두 보이고, 고르면 아이콘만 쓴다)
 * @property {object | null} loading 처리 중인 사진의 표식
 */

/**
 * 기타 화자 추가·고치기 창. 피커(ui/picker)의 검색창이 곧 이름 칸이고, 그 왼쪽에 아이콘(사진) 버튼, 오른쪽에 `정하기`, 아래에 프리셋·리스너 격자를 둔다.
 */
export class OtherPicker {
  /**
   * @param {object} opts
   * @param {ShadowRoot} opts.root 에디터의 shadow root (파일 입력을 둔다)
   * @param {import('./crop.js').CropDialog} opts.crop 사진 자르기 창
   * @param {Map<string, { blob: Blob, bitmap: ImageBitmap }>} opts.customPhotos 고른 사진을 담아 두는 곳
   * @param {(speaker: Speaker) => Node} opts.glyphOf
   * @param {() => import('./presets.js').Preset[]} opts.getPresets
   * @param {(includeGraduated: boolean) => import('../../common/members/api.js').IndexedItem[]} opts.getIndex
   * @param {(speaker: Speaker, info: { old: Speaker | null, all: boolean }) => void} opts.onDone 정했다 (all: old를 쓰는 줄을 모두 바꿀지)
   * @param {(reason: 'escape' | 'outside', from: From) => void} opts.onClose 정하지 않고 닫았다
   * @param {() => void} opts.onApply Ctrl+Enter: 정한 뒤 넣기
   */
  constructor({ root, crop, customPhotos, glyphOf, getPresets, getIndex, onDone, onClose, onApply }) {
    this.crop = crop;
    this.customPhotos = customPhotos;
    this.glyphOf = glyphOf;
    this.getPresets = getPresets;
    this.getIndex = getIndex;
    this.onDone = onDone;
    this.onApply = onApply;
    /** 졸업 멤버의 리스너도 보일지 (열 때마다 꺼진다) */
    this.graduated = false;
    /** @type {Session | null} */
    this.session = null;
    /** 파일 창을 연 때의 session @type {Session | null} */
    this.fileSession = null;

    this.title = el('div', 'o-title');
    const iconBox = el('span', 'o-icon-box');
    this.iconButton = /** @type {HTMLButtonElement} */ (el('button', 'o-icon'));
    this.iconButton.type = 'button';
    this.clearButton = /** @type {HTMLButtonElement} */ (el('button', 'o-clear', '✕'));
    this.clearButton.type = 'button';
    this.clearButton.tabIndex = -1;
    this.clearButton.title = '아이콘 지우기 (Delete)';
    this.clearButton.setAttribute('aria-label', '아이콘 지우기');
    iconBox.append(this.iconButton, this.clearButton);
    const ok = /** @type {HTMLButtonElement} */ (el('button', 'o-ok', '정하기'));
    ok.type = 'button';
    const top = el('div', 'o-top');
    this.allRow = el('label', 'o-all');
    this.allCheck = document.createElement('input');
    this.allCheck.type = 'checkbox';
    this.allText = el('span', '');
    this.allRow.append(this.allCheck, this.allText);
    this.note = el('div', 'o-note');
    top.append(this.allRow, this.note);

    this.picker = createMemberPicker(
      {
        name: 'dialogue-emoji-picker',
        title: '기타 화자',
        emptyText: '이름을 쓰고 Enter로 정합니다',
        listHint: () => [],
        slots: { title: this.title, lead: iconBox, trail: ok, top },
        styles: CSS,
        hint: ({ item }) => this.hintFor(item),
        toggles: [
          {
            label: '졸업 멤버 포함',
            icon: GRADUATED_ICON,
            flag: 'g',
            get: () => this.graduated,
            set: (on) => {
              this.graduated = on;
              this.render();
            },
          },
        ],
      },
      {
        onPick: (item, { shift }) => this.pick(item, shift),
        onSubmit: () => this.submit(),
        onQuery: () => {
          if (this.session) this.session.typed = true;
          this.render();
        },
        onClose: (reason) => {
          const session = this.session;
          this.session = null;
          if (session) onClose(reason, session.from);
        },
        onKey: (e) => this.handleKey(e),
      },
    );
    this.picker.input.setAttribute('aria-label', '기타 화자 이름');

    this.iconButton.addEventListener('click', () => this.openFile());
    this.clearButton.addEventListener('click', () => this.clearIcon());
    ok.addEventListener('click', () => this.submit());
    this.picker.panel.addEventListener('paste', (e) => this.handlePaste(/** @type {ClipboardEvent} */ (e)));

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = 'image/*';
    this.fileInput.hidden = true;
    this.fileInput.className = 'photo-file';
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (file && this.session && this.session === this.fileSession) this.usePhoto(file);
    });
    root.append(this.fileInput);
  }

  get isOpen() {
    return !!this.session;
  }

  /**
   * @param {DOMRect} anchor
   * @param {{ old?: Speaker | null, count?: number, from: From }} opts
   */
  open(anchor, { old = null, count = 0, from }) {
    this.close();
    this.graduated = false;
    this.session = {
      old,
      count,
      from,
      emoji: old && old.emoji !== OTHER_EMOJI ? old.emoji : '',
      photo: old?.photo ?? '',
      typed: false,
      none: false,
      loading: null,
    };
    const title = old ? '기타 화자 고치기' : '기타 화자 추가';
    this.title.textContent = title;
    this.picker.setTitle(title, '이름 쓰기 · 프리셋·리스너 찾기');
    this.allRow.hidden = count < 2;
    this.allCheck.checked = true;
    this.allText.textContent = `같은 화자 ${count}줄 모두 바꾸기`;
    this.picker.open('full', anchor, old?.name ?? '');
    this.render();
    this.picker.place(anchor);
    this.picker.input.select();
  }

  /** 정하지 않고 닫는다 (onClose를 부르지 않는다) */
  close() {
    this.session = null;
    this.picker.close();
  }

  /** 멤버·프리셋 목록이 새로 들어오면 후보를 다시 맞춘다 */
  refresh() {
    if (this.session) this.render();
  }

  destroy() {
    this.close();
    this.picker.destroy();
    this.fileInput.remove();
  }

  /* ── 후보 ── */

  /** 프리셋 후보. 리스너 칸과 같은 모양으로 만든다 (fans[0]이 화자 이름). 이모지가 없으면 기본 아이콘 */
  presetIndex() {
    return buildIndex(
      this.getPresets().map((p) => ({ ko: p.name, en: '', aliases: p.aliases, units: [], emoji: p.emoji || OTHER_EMOJI, fans: [p.name] })),
    );
  }

  /**
   * 리스너 후보. 리스너 이름이 있는 멤버마다 대표 리스너 하나를 한 칸으로 만든다
   * (칸 이름은 리스너 이름, 이모지는 리스너 이모지·없으면 멤버 이모지). 멤버 이름·별명과 다른 리스너 이름으로도 찾는다.
   * 이름·이모지가 같은 리스너(후와와·모코코의 러피언즈)는 한 칸으로 합친다
   * @param {boolean} graduated 졸업 멤버도 넣을지
   */
  listenerIndex(graduated) {
    /** @type {Map<string, { ko: string, en: string, aliases: string[], units: string[], emoji: string, fans: string[] }>} */
    const listeners = new Map();
    for (const { item: m } of this.getIndex(graduated)) {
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

  render() {
    const session = this.session;
    if (!session || !this.picker.isOpen) return;
    const { name } = splitName(this.picker.input.value);
    const query = session.typed && this.picker.typedToggle() < 0 ? name : '';
    const presets = this.presetIndex();
    const listeners = this.listenerIndex(this.graduated);
    const found = query ? search([...presets, ...listeners], query) : [];
    session.none = !!query && !found.length;
    this.note.hidden = !session.none;
    this.note.textContent = session.none ? `‘${query}’ 이름은 그대로 두고 아이콘만 고를 수 있습니다` : '';
    if (found.length) this.picker.setGroups([{ name: '이 이름으로 찾은 것', results: found }]);
    else {
      const top = presets.length ? [{ name: '프리셋', results: search(presets, '') }] : [];
      this.picker.setGroups([...top, ...groupItems(listeners)]);
    }
    this.paintIcon();
  }

  /** @param {any} item 강조한 후보 @returns {[string, string][] | null} */
  hintFor(item) {
    const session = this.session;
    if (!session) return null;
    const back = { menu: '목록으로', picker: '멤버 창으로', text: '그만두기' }[session.from];
    if (item) {
      if (session.none) return [['Enter', '이 아이콘 쓰기'], ['Esc', back]];
      return [['Enter', `${item.fans[0]}(으)로 정하기`], ['Shift+Enter', '아이콘만 쓰기'], ['Esc', back]];
    }
    const { name } = splitName(this.picker.input.value);
    return [...(name ? [['Enter', `‘${name}’(으)로 정하기`]] : []), ['↓', '아래에서 고르기'], ['Ctrl+V', '사진 붙여넣기'], ['Esc', back]];
  }

  /* ── 아이콘 ── */

  /** 지금 정하면 쓸 아이콘: 이름 앞의 이모지, 고른 사진, 고른 아이콘, 이름이 똑같은 프리셋·리스너의 이모지 차례 */
  face() {
    const session = /** @type {Session} */ (this.session);
    const { emoji, name } = splitName(this.picker.input.value);
    if (emoji) return { emoji, photo: '' };
    if (session.photo) return { emoji: session.emoji, photo: session.photo };
    if (session.emoji) return { emoji: session.emoji, photo: '' };
    const list = [...this.presetIndex(), ...this.listenerIndex(true)].map(({ item }) => ({ name: item.ko, emoji: item.emoji }));
    const exact = emojiOfName(list, name);
    return { emoji: exact === OTHER_EMOJI ? '' : exact, photo: '' };
  }

  paintIcon() {
    const session = this.session;
    if (!session) return;
    const { emoji, photo } = this.face();
    const has = !!(emoji || photo);
    const cam = el('span', 'o-cam');
    cam.innerHTML = CAMERA_ICON;
    const nodes = [cam];
    if (has) {
      const glyph = el('span', 'spk');
      glyph.append(this.glyphOf({ id: '', emoji, name: '', other: true, photo }));
      nodes.unshift(glyph);
    }
    this.iconButton.replaceChildren(...nodes);
    this.iconButton.classList.toggle('has', has);
    this.iconButton.title = `${has ? '사진으로 바꾸기' : '사진 고르기'} · Ctrl+V로 붙여넣기`;
    this.iconButton.setAttribute('aria-label', this.iconButton.title);
    this.clearButton.hidden = !(session.photo || session.emoji || splitName(this.picker.input.value).emoji);
  }

  /** 이름 앞에 친 이모지를 뗀다 */
  stripEmoji() {
    const { emoji, name } = splitName(this.picker.input.value);
    if (emoji) this.picker.input.value = name;
  }

  clearIcon() {
    const session = this.session;
    if (!session) return;
    session.emoji = '';
    session.photo = '';
    session.loading = null;
    this.stripEmoji();
    this.picker.focusInput();
    this.paintIcon();
    this.picker.renderStatus();
  }

  /* ── 정하기 ── */

  /** @param {any} item @param {boolean} shift */
  pick(item, shift) {
    const session = this.session;
    if (!session) return;
    if (shift || session.none) {
      // 아이콘만 쓰고 친 이름은 둔다
      session.emoji = item.emoji;
      session.photo = '';
      session.loading = null;
      this.stripEmoji();
      this.picker.focusInput();
      this.picker.setActive(-1);
      this.paintIcon();
      return;
    }
    this.done({ id: '', emoji: item.emoji, name: item.fans[0], other: true });
  }

  /** 친 이름으로 정한다. 정하지 못하면 false */
  submit() {
    const session = this.session;
    if (!session) return false;
    const { name } = splitName(this.picker.input.value);
    if (!name || session.loading) {
      this.picker.focusInput();
      this.picker.setNotice(name ? '사진을 처리하는 중입니다. 잠시 뒤에 다시 정해 주세요' : '이름을 쓰거나 아래에서 골라 주세요', true);
      return false;
    }
    const { emoji, photo } = this.face();
    this.done({ id: '', emoji: emoji || OTHER_EMOJI, name, other: true, ...(photo && { photo }) });
    return true;
  }

  /** @param {Speaker} speaker */
  done(speaker) {
    const session = /** @type {Session} */ (this.session);
    const all = session.count < 2 || this.allCheck.checked;
    this.close();
    this.onDone(speaker, { old: session.old, all });
  }

  /** @param {KeyboardEvent} e */
  handleKey(e) {
    if (e.isComposing || e.keyCode === 229) return false;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      if (this.submit()) this.onApply();
      return true;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.composedPath()[0] === this.iconButton) {
      this.clearIcon();
      return true;
    }
    return false;
  }

  /* ── 사진 ── */

  openFile() {
    if (!this.session) return;
    this.fileSession = this.session;
    this.fileInput.value = ''; // 같은 파일을 다시 골라도 change가 나게
    this.fileInput.click();
  }

  /** 붙여넣은 이미지는 사진으로 쓴다 (사이트 에디터로 새지 않게 여기서 끊는다) @param {ClipboardEvent} e */
  handlePaste(e) {
    if (!this.session) return;
    const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    this.usePhoto(file);
  }

  /**
   * 자르기 창에서 고른 부분을 정사각형 JPEG로 줄여 아이콘 사진으로 둔다.
   * 취소하면 원래 것을 둔다. 처리하는 사이에 창이 닫혔거나 다른 사진·아이콘을 골랐으면 버린다
   * @param {Blob} file
   */
  async usePhoto(file) {
    const session = this.session;
    if (!session) return;
    const token = {};
    session.loading = token;
    const stale = () => this.session !== session || session.loading !== token;
    // 앞의 사진을 자르는 중이면 새 사진으로 갈아탄다
    if (this.crop.isOpen) {
      this.crop.close();
      this.picker.suspended = false;
      this.picker.focusInput();
    }
    let key;
    /** @type {ImageBitmap | undefined} */
    let source;
    try {
      source = await createImageBitmap(file);
      if (stale()) return;
      // 자르기 창을 누르거나 포커스를 옮겨도 이 창이 닫히거나 포커스를 되찾지 않게 한다
      this.picker.suspended = true;
      const area = await this.crop.open(source);
      if (stale()) return;
      this.picker.suspended = false;
      this.picker.focusInput();
      if (!area) {
        session.loading = null;
        return;
      }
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
      session.loading = null;
      this.picker.suspended = false;
      this.picker.setNotice('이미지를 열지 못했습니다', true);
      return;
    } finally {
      source?.close();
    }
    session.loading = null;
    session.photo = key;
    this.stripEmoji();
    this.paintIcon();
    this.picker.renderStatus();
  }
}

/** @param {string} tag @param {string} className @param {string} [text] */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
