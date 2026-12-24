import { renderKeyHint } from 'arca-command-client';

/**
 * 기타 화자 사진의 `사진 자르기` 창. 사진 위의 동그란 영역을 옮기고 크기를 바꿔 쓸 부분을 고른다.
 * 에디터의 shadow root 안에 따로 띄우고(스타일은 style.css), 키는 에디터가 handleKey로 넘겨준다.
 * - 끌기(동그라미 밖을 누르면 그 자리로 옮긴 뒤 끈다)·방향키(Shift면 크게): 옮기기
 * - 휠·`크기` 슬라이더·`+` `-`: 크기 (슬라이더는 오른쪽으로 밀수록 동그라미가 작아진다)
 * - Enter: 정하기, Esc: 취소 (바깥을 눌러서는 닫지 않는다)
 */

/** 가장 작은 영역은 짧은 변의 1/MAX_ZOOM */
const MAX_ZOOM = 6;
/** 화면용 사본의 짧은 변·긴 변 상한(px). 가장 작은 영역도 96px 미리보기의 두 배는 되게 한다 */
const COPY_SHORT = 1152;
const COPY_LONG = 4096;
/** 방향키 한 번에 옮기는 거리 (영역 한 변에 대한 비율) */
const MOVE_STEP = 0.04;
const MOVE_STEP_LARGE = 0.2;
const KEY_ZOOM = 1.1;
const WHEEL_ZOOM = 1.08;

/** 원본 픽셀로 나타낸 정사각형 영역 @typedef {{ x: number, y: number, side: number }} Crop */

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

/** 처음 영역: 짧은 변만 한 정사각형. 가로로 길면 가운데, 세로로 길면 맨 위(얼굴이 위쪽에 있는 사진이 많다) @returns {Crop} */
export function initialCrop(w, h) {
  const side = Math.min(w, h);
  return { x: (w - side) / 2, y: 0, side };
}

/** 사진 밖으로 나가지 않게 옮긴다 @param {Crop} crop @returns {Crop} */
export function moveCrop(crop, dx, dy, w, h) {
  return { x: clamp(crop.x + dx, 0, w - crop.side), y: clamp(crop.y + dy, 0, h - crop.side), side: crop.side };
}

/** 중심을 둔 채 크기를 바꾼다. 사진 밖으로 나가면 안으로 밀어 넣는다 @param {Crop} crop @param {number} side @returns {Crop} */
export function resizeCrop(crop, side, w, h) {
  const short = Math.min(w, h);
  const next = clamp(side, short / MAX_ZOOM, short);
  const shift = (crop.side - next) / 2;
  return { x: clamp(crop.x + shift, 0, w - next), y: clamp(crop.y + shift, 0, h - next), side: next };
}

const DRAG_ICON =
  '<svg viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="10" y="3" width="12" height="18" rx="6"/><path d="M16 3v7h-6V9a6 6 0 0 1 6-6z" fill="currentColor"/><path d="M5 9l-3 3 3 3M27 9l3 3-3 3"/></svg>';
const WHEEL_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="12" height="18" rx="6"/><path d="M9 7v4" stroke-width="3"/><path d="M18 9l2.5-3L23 9M18 15l2.5 3 2.5-3"/></svg>';

const mouseItem = (icon, name, label) =>
  `<span class="key-item"><span class="mouse" role="img" aria-label="${name}" title="${name}">${icon}</span> ${label}</span>`;

const TEMPLATE = `
  <div class="crop" role="dialog" aria-modal="true" aria-label="사진 자르기">
    <header class="head">
      <h2 class="title">사진 자르기</h2>
      <button type="button" class="close crop-x" aria-label="닫기">✕</button>
    </header>
    <div class="crop-body">
      <div class="crop-view"><canvas class="crop-canvas" tabindex="0" aria-label="자를 부분. 방향키로 옮기고 +와 -로 크기를 바꾼다"></canvas></div>
      <div class="crop-side">
        <span>잘린 모습</span><canvas class="crop-big"></canvas>
        <span class="crop-small-label">글에 보일 크기</span><canvas class="crop-small"></canvas>
      </div>
    </div>
    <label class="crop-zoom">크기<input type="range" min="0" max="100" step="any" value="0" tabindex="-1"></label>
    <footer class="foot">
      <span class="hint">
        <span class="hint-group"><span class="hint-label">마우스</span><span class="hint-keys">${mouseItem(DRAG_ICON, '끌기', '옮기기')}${mouseItem(WHEEL_ICON, '휠', '크기')}</span></span>
        <span class="hint-group"><span class="hint-label">키보드</span><span class="hint-keys crop-keys"></span></span>
      </span>
      <button type="button" class="crop-cancel">취소</button>
      <button type="button" class="crop-ok primary">이 부분 쓰기</button>
    </footer>
  </div>`;

export class CropDialog {
  /** @param {ShadowRoot} root 창을 붙일 에디터의 shadow root */
  constructor(root) {
    this.root = root;
    this.el = Object.assign(document.createElement('div'), { className: 'crop-back', hidden: true, innerHTML: TEMPLATE });
    const find = (selector) => /** @type {any} */ (this.el.querySelector(selector));
    /** @type {HTMLElement} */
    this.view = find('.crop-view');
    /** @type {HTMLCanvasElement} */
    this.canvas = find('.crop-canvas');
    /** @type {HTMLCanvasElement} */
    this.big = find('.crop-big');
    /** @type {HTMLCanvasElement} */
    this.small = find('.crop-small');
    /** @type {HTMLInputElement} */
    this.range = find('input[type=range]');
    this.okButton = find('.crop-ok');
    this.cancelButtons = [find('.crop-x'), find('.crop-cancel')];
    renderKeyHint(find('.crop-keys'), [
      ['↑↓←→', '옮기기'],
      ['+·-', '크기'],
      ['Enter', '정하기'],
      ['Esc', '취소'],
    ]);

    /** open의 Promise를 끝낼 함수. 열려 있을 때만 있다 @type {((crop: Crop | null) => void) | null} */
    this.resolve = null;
    /** 원본 크기 */
    this.w = 0;
    this.h = 0;
    /** @type {Crop} */
    this.crop = { x: 0, y: 0, side: 0 };
    /** 원본을 줄여 흰 바탕에 그린 사본. 끌 때마다 큰 원본을 그리지 않게 한다 @type {HTMLCanvasElement | null} */
    this.copy = null;
    /** 지금 화면 크기에 맞춘 사본 @type {HTMLCanvasElement | null} */
    this.screen = null;
    /** 끄는 중이면 누른 곳과 영역 왼쪽 위의 차이 @type {{ id: number, dx: number, dy: number } | null} */
    this.drag = null;
    /** 창 크기가 바뀌면 사진을 다시 맞춘다 @type {ResizeObserver | null} */
    this.observer = null;

    this.bind();
    root.append(this.el);
  }

  get isOpen() {
    return !!this.resolve;
  }

  /**
   * 창을 연다. 이미 열려 있으면 앞의 것은 null로 끝낸다. bitmap은 닫지 않는다
   * @param {ImageBitmap} bitmap
   * @returns {Promise<Crop | null>} 고른 영역. 취소하면 null
   */
  open(bitmap) {
    this.close();
    this.w = bitmap.width;
    this.h = bitmap.height;
    this.crop = initialCrop(this.w, this.h);
    const scale = Math.min(1, COPY_SHORT / Math.min(this.w, this.h), COPY_LONG / Math.max(this.w, this.h));
    this.copy = scaledCopy(bitmap, this.w * scale, this.h * scale);
    this.el.hidden = false;
    this.fit();
    if (typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => this.fit());
      this.observer.observe(this.view);
    }
    this.canvas.focus(/** @type {FocusOptions} */ ({ preventScroll: true, focusVisible: false }));
    return new Promise((resolve) => (this.resolve = resolve));
  }

  /** 열려 있으면 고르지 않고 닫는다 */
  close() {
    this.finish(null);
  }

  /** @param {Crop | null} result */
  finish(result) {
    const resolve = this.resolve;
    if (!resolve) return;
    this.resolve = null;
    this.observer?.disconnect();
    this.observer = null;
    this.drag = null;
    this.canvas.classList.remove('drag');
    this.el.hidden = true;
    this.copy = null;
    this.screen = null;
    resolve(result);
  }

  confirm() {
    this.finish({ ...this.crop });
  }

  bind() {
    const { canvas, el } = this;
    this.okButton.addEventListener('click', () => this.confirm());
    for (const button of this.cancelButtons) button.addEventListener('click', () => this.close());
    // 에디터가 바깥을 누른 것으로 보지 않게 여기서 끊는다. 포커스가 페이지로 빠지면 키를 받지 못하므로 옮기지 않는다
    el.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (e.target !== this.range) e.preventDefault();
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault(); // 뒤의 글이 스크롤되지 않게
        if (!this.isOpen || !e.deltaY || !e.composedPath().includes(this.view)) return;
        this.resize(this.crop.side * (e.deltaY > 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM));
      },
      { passive: false },
    );
    this.range.addEventListener('input', () => {
      const max = Math.min(this.w, this.h);
      this.resize(max - ((max - max / MAX_ZOOM) * Number(this.range.value)) / 100);
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.isOpen || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      canvas.focus(/** @type {FocusOptions} */ ({ preventScroll: true, focusVisible: false }));
      const { x, y } = this.pointOf(e);
      const radius = this.crop.side / 2;
      const dx = x - this.crop.x - radius;
      const dy = y - this.crop.y - radius;
      // 동그라미 밖을 누르면 그 자리를 가운데로 옮긴 뒤 끈다
      if (Math.hypot(dx, dy) > radius) this.move(dx, dy);
      this.drag = { id: e.pointerId, dx: x - this.crop.x, dy: y - this.crop.y };
      canvas.classList.add('drag');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.drag?.id !== e.pointerId) return;
      const { x, y } = this.pointOf(e);
      this.move(x - this.drag.dx - this.crop.x, y - this.drag.dy - this.crop.y);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(type, () => {
        this.drag = null;
        canvas.classList.remove('drag');
      });
    }
  }

  /** 누른 곳의 원본 좌표 @param {PointerEvent} e */
  pointOf(e) {
    const box = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - box.left) * this.w) / box.width, y: ((e.clientY - box.top) * this.h) / box.height };
  }

  move(dx, dy) {
    this.crop = moveCrop(this.crop, dx, dy, this.w, this.h);
    this.paint();
  }

  resize(side) {
    this.crop = resizeCrop(this.crop, side, this.w, this.h);
    this.paint();
  }

  /** 사진을 보이는 칸에 맞추고 다시 그린다 */
  fit() {
    if (!this.copy) return;
    const dpr = window.devicePixelRatio || 1;
    // 포커스 테두리가 잘리지 않게 여백을 둔다
    const k = Math.max(0, Math.min((this.view.clientWidth - 8) / this.w, (this.view.clientHeight - 8) / this.h));
    this.canvas.style.width = `${this.w * k}px`;
    this.canvas.style.height = `${this.h * k}px`;
    this.canvas.width = Math.max(1, Math.round(this.w * k * dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * k * dpr));
    this.screen = scaledCopy(this.copy, this.canvas.width, this.canvas.height);
    this.big.width = this.big.height = Math.round(96 * dpr);
    this.small.width = this.small.height = Math.round(40 * dpr);
    this.paint();
  }

  paint() {
    const { copy, screen, canvas, crop } = this;
    const g = canvas.getContext('2d');
    if (!g || !copy || !screen) return;
    const dpr = window.devicePixelRatio || 1;
    const k = canvas.width / this.w;
    const r = (crop.side * k) / 2;
    const cx = crop.x * k + r;
    const cy = crop.y * k + r;
    g.drawImage(screen, 0, 0);
    // 동그라미 밖을 어둡게
    g.fillStyle = 'rgba(0, 0, 0, 0.55)';
    g.beginPath();
    g.rect(0, 0, canvas.width, canvas.height);
    g.moveTo(cx + r, cy);
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill('evenodd');
    g.strokeStyle = '#fff';
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.arc(cx, cy, Math.max(0, r - dpr), 0, Math.PI * 2);
    g.stroke();

    const s = copy.width / this.w;
    for (const preview of [this.big, this.small]) {
      const p = preview.getContext('2d');
      p.imageSmoothingQuality = 'high';
      p.drawImage(copy, crop.x * s, crop.y * s, crop.side * s, crop.side * s, 0, 0, preview.width, preview.height);
    }

    const max = Math.min(this.w, this.h);
    this.range.value = String((100 * (max - crop.side)) / (max - max / MAX_ZOOM));
  }

  /**
   * 창이 열려 있는 동안의 키. 에디터나 사이트로 새지 않게 브라우저 단축키(Ctrl·Alt·Cmd)를 빼고 모두 여기서 끝낸다
   * @param {KeyboardEvent} e
   */
  handleKey(e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.ctrlKey || e.altKey || e.metaKey) {
      if (e.key === 'Enter') e.preventDefault();
      return;
    }
    const target = e.composedPath()[0];
    const step = this.crop.side * (e.shiftKey ? MOVE_STEP_LARGE : MOVE_STEP);
    const arrow = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (arrow) this.move(arrow[0], arrow[1]);
    else if (e.key === '+' || e.key === '=') this.resize(this.crop.side / KEY_ZOOM);
    else if (e.key === '-') this.resize(this.crop.side * KEY_ZOOM);
    else if (e.key === 'Enter' || e.key === ' ') {
      // 파일 버튼을 누른 Enter가 눌린 채 반복되어 바로 정해지지 않게 한다
      if (!e.repeat) {
        if (this.cancelButtons.includes(target)) this.close();
        else if (e.key === 'Enter' || target === this.okButton) this.confirm();
      }
    } else if (e.key === 'Escape') this.close();
    else if (e.key === 'Tab') this.cycleFocus(e.shiftKey);
    else return;
    e.preventDefault();
  }

  /** Tab이 창 안에서만 돌게 한다 @param {boolean} back */
  cycleFocus(back) {
    const order = [this.cancelButtons[0], this.canvas, this.cancelButtons[1], this.okButton];
    const i = order.indexOf(this.root.activeElement);
    const next = i < 0 ? 1 : (i + (back ? order.length - 1 : 1)) % order.length;
    order[next].focus();
  }
}

/**
 * 흰 바탕(투명한 부분이 결과처럼 보이게)에 source를 width×height로 그린 canvas
 * @param {CanvasImageSource} source
 */
function scaledCopy(source, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const g = canvas.getContext('2d');
  if (!g) return canvas;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
