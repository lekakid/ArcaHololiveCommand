import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyRouter, swallowImeEcho } from './ime-keys.js';

/** keydown 이벤트 흉내. 조합 중이면 key가 'Process'로 오고 어떤 키인지는 code로만 안다 */
function keydown(code, { composing = false, keyCode, shift = false } = {}) {
  return {
    key: composing ? 'Process' : code,
    code,
    isComposing: composing,
    keyCode: keyCode ?? (composing ? 229 : 0),
    shiftKey: shift,
    preventDefault: vi.fn(),
    stopImmediatePropagation: vi.fn(),
  };
}

function setup({ handled = true, defer = ['Enter', 'ArrowDown'] } = {}) {
  const calls = [];
  const handle = vi.fn((key, shift) => {
    calls.push(['handle', key, shift]);
    return typeof handled === 'function' ? handled(key) : handled;
  });
  const beforeDeferred = vi.fn(() => calls.push(['before']));
  const router = createKeyRouter({ handle, willHandle: (key) => defer.includes(key), beforeDeferred });
  return { router, handle, beforeDeferred, calls };
}

beforeEach(() => {
  vi.useFakeTimers();
  swallowImeEcho(keydown('F24')); // 앞 테스트가 남긴 기억을 버린다
});

afterEach(() => {
  vi.useRealTimers();
});

describe('조합 중이 아닐 때', () => {
  it('처리했으면 이벤트를 소비한다', () => {
    const { router, handle } = setup();
    const e = keydown('Enter', { shift: true });
    expect(router.onKeyDown(e)).toBe(true);
    expect(handle).toHaveBeenCalledWith('Enter', true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.stopImmediatePropagation).toHaveBeenCalled();
  });

  it('처리하지 않았으면 그대로 둔다', () => {
    const { router } = setup({ handled: false });
    const e = keydown('a');
    expect(router.onKeyDown(e)).toBe(false);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('NumpadEnter는 Enter로 처리한다', () => {
    const { router, handle } = setup();
    router.onKeyDown(keydown('NumpadEnter'));
    expect(handle).toHaveBeenCalledWith('Enter', false);
  });
});

describe('조합 중일 때', () => {
  it('미룰 키는 기본 동작만 막고, 조합이 끝난 뒤 처리한다', () => {
    const { router, handle, calls } = setup();
    const e = keydown('Enter', { composing: true, shift: true });
    expect(router.onKeyDown(e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(handle).not.toHaveBeenCalled();

    router.onCompositionEnd();
    expect(handle).not.toHaveBeenCalled(); // 조합 확정 처리 뒤로 미룬다
    vi.runAllTimers();
    expect(calls).toEqual([['before'], ['handle', 'Enter', true]]);
  });

  it('keyCode 229도 조합 중으로 본다', () => {
    const { router, handle } = setup();
    const e = { ...keydown('Enter'), key: 'Process', keyCode: 229 };
    expect(router.onKeyDown(e)).toBe(true);
    expect(handle).not.toHaveBeenCalled();
  });

  it('조합 중 NumpadEnter도 Enter로 미룬다', () => {
    const { router, handle } = setup();
    router.onKeyDown(keydown('NumpadEnter', { composing: true }));
    router.onCompositionEnd();
    vi.runAllTimers();
    expect(handle).toHaveBeenCalledWith('Enter', false);
  });

  it('미루지 않을 키는 그대로 둔다', () => {
    const { router, handle } = setup();
    const e = keydown('KeyA', { composing: true });
    expect(router.onKeyDown(e)).toBe(false);
    expect(e.preventDefault).not.toHaveBeenCalled();
    router.onCompositionEnd();
    vi.runAllTimers();
    expect(handle).not.toHaveBeenCalled();
  });

  it('미룬 키가 없으면 조합이 끝나도 아무것도 하지 않는다', () => {
    const { router, handle, beforeDeferred } = setup();
    router.onCompositionEnd();
    vi.runAllTimers();
    expect(handle).not.toHaveBeenCalled();
    expect(beforeDeferred).not.toHaveBeenCalled();
  });
});

describe('조합 확정 뒤 다시 오는 같은 키', () => {
  function deferEnter(opts) {
    const s = setup(opts);
    s.router.onKeyDown(keydown('Enter', { composing: true }));
    s.router.onCompositionEnd();
    vi.runAllTimers();
    s.handle.mockClear();
    return s;
  }

  it('300ms 안에 오면 먹는다', () => {
    const { router, handle } = deferEnter();
    vi.advanceTimersByTime(100);
    const e = keydown('Enter');
    expect(router.onKeyDown(e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(handle).not.toHaveBeenCalled();
  });

  it('한 번만 먹는다', () => {
    const { router, handle } = deferEnter();
    router.onKeyDown(keydown('Enter'));
    router.onKeyDown(keydown('Enter'));
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('300ms가 지나면 새 키로 처리한다', () => {
    const { router, handle } = deferEnter();
    vi.advanceTimersByTime(300);
    router.onKeyDown(keydown('Enter'));
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('다른 키가 오면 먹지 않고, 그 뒤의 같은 키도 먹지 않는다', () => {
    const { router, handle } = deferEnter();
    router.onKeyDown(keydown('ArrowDown'));
    router.onKeyDown(keydown('Enter'));
    expect(handle.mock.calls).toEqual([['ArrowDown', false], ['Enter', false]]);
  });

  it('미룬 키를 처리하지 않았으면 먹지 않는다', () => {
    const { router, handle } = deferEnter({ handled: false });
    router.onKeyDown(keydown('Enter'));
    expect(handle).toHaveBeenCalledTimes(1);
  });
});

it('조합 확정 처리보다 같은 키가 먼저 다시 오면 지금 처리하고, 미룬 처리는 하지 않는다', () => {
  const { router, handle, calls } = setup();
  router.onKeyDown(keydown('Enter', { composing: true }));
  router.onCompositionEnd();
  router.onKeyDown(keydown('Enter')); // 타이머보다 먼저
  vi.runAllTimers();
  expect(calls).toEqual([['before'], ['handle', 'Enter', false]]);
  expect(handle).toHaveBeenCalledTimes(1);
});

describe('다시 오는 키를 라우터끼리 함께 막는다', () => {
  function deferEnter() {
    const s = setup();
    s.router.onKeyDown(keydown('Enter', { composing: true }));
    s.router.onCompositionEnd();
    vi.runAllTimers();
    return s;
  }

  it('미뤄 처리하며 포커스가 다른 라우터로 옮겨 가도 먹는다', () => {
    deferEnter();
    const other = setup();
    const e = keydown('Enter');
    expect(other.router.onKeyDown(e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(other.handle).not.toHaveBeenCalled();
  });

  it('라우터를 거치지 않는 keydown(버튼·목록)도 한 번 먹는다', () => {
    deferEnter();
    const e = keydown('NumpadEnter');
    expect(swallowImeEcho(e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.stopImmediatePropagation).toHaveBeenCalled();
    expect(swallowImeEcho(keydown('Enter'))).toBe(false);
  });

  it('다른 키·조합 중 키·시간이 지난 키는 먹지 않는다', () => {
    deferEnter();
    expect(swallowImeEcho(keydown('Tab'))).toBe(false);
    deferEnter();
    expect(swallowImeEcho(keydown('Enter', { composing: true }))).toBe(false);
    deferEnter();
    vi.advanceTimersByTime(300);
    expect(swallowImeEcho(keydown('Enter'))).toBe(false);
  });
});
