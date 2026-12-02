import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GM_setValue, emitRemoteChange, rawGM, resetGM } from '$';
import {
  dropRemovedFeatureValues,
  getFeatureOptions,
  hasCustomSettings,
  isFeatureEnabled,
  onSettingsChange,
  resetFeatureSettings,
  setFeatureEnabled,
  setFeatureOption,
} from './store.js';

/** @returns {import('../features/index.js').Feature} */
const feature = (over = {}) => ({
  id: 'emoji-command',
  name: '이모지',
  defaultEnabled: true,
  options: [
    { key: 'graduated', label: '졸업', type: 'toggle', default: false },
    { key: 'format', label: '형식', type: 'choice', default: 'result', choices: [{ value: 'result' }, { value: 'paren' }] },
  ],
  ...over,
});

const saved = () => rawGM();

beforeEach(() => {
  resetGM();
});

describe('켜기/끄기', () => {
  it('저장한 값이 없으면 기본값', () => {
    expect(isFeatureEnabled(feature())).toBe(true);
    expect(isFeatureEnabled(feature({ defaultEnabled: false }))).toBe(false);
  });

  it('기본값과 다른 값만 저장한다', () => {
    const f = feature();
    setFeatureEnabled(f, false);
    expect(isFeatureEnabled(f)).toBe(false);
    expect(saved()['settings:enabled']).toEqual({ 'emoji-command': false });

    setFeatureEnabled(f, true);
    expect(isFeatureEnabled(f)).toBe(true);
    expect(saved()['settings:enabled']).toEqual({});
  });

  it('기본값이 바뀌면 손대지 않은 기능은 새 기본값을 따른다', () => {
    setFeatureEnabled(feature(), true);
    expect(isFeatureEnabled(feature({ defaultEnabled: false }))).toBe(false);
  });

  it('의존 모듈은 늘 켜져 있고 저장하지 않는다', () => {
    const lib = feature({ id: 'members', library: true, defaultEnabled: false });
    expect(isFeatureEnabled(lib)).toBe(true);
    setFeatureEnabled(lib, false);
    expect(isFeatureEnabled(lib)).toBe(true);
    expect(saved()['settings:enabled']).toBeUndefined();
  });

  it('저장된 값이 불리언이 아니면 기본값', () => {
    GM_setValue('settings:enabled', { 'emoji-command': 'no' });
    expect(isFeatureEnabled(feature())).toBe(true);
  });

  it('저장된 값이 객체가 아니면 비어 있는 것으로 본다', () => {
    GM_setValue('settings:enabled', 'broken');
    expect(isFeatureEnabled(feature())).toBe(true);
    setFeatureEnabled(feature(), false);
    expect(saved()['settings:enabled']).toEqual({ 'emoji-command': false });
  });
});

describe('세부 설정', () => {
  it('저장한 값이 없으면 기본값', () => {
    expect(getFeatureOptions(feature())).toEqual({ graduated: false, format: 'result' });
    expect(getFeatureOptions(feature({ options: undefined }))).toEqual({});
  });

  it('바꾼 값만 저장하고, 기본값으로 돌리면 지운다', () => {
    const f = feature();
    setFeatureOption(f, 'format', 'paren');
    setFeatureOption(f, 'graduated', true);
    expect(getFeatureOptions(f)).toEqual({ graduated: true, format: 'paren' });
    expect(saved()['settings:options']).toEqual({ 'emoji-command': { format: 'paren', graduated: true } });

    setFeatureOption(f, 'format', 'result');
    expect(saved()['settings:options']).toEqual({ 'emoji-command': { graduated: true } });
    setFeatureOption(f, 'graduated', false);
    expect(saved()['settings:options']).toEqual({}); // 빈 기능 항목도 지운다
  });

  it('쓸 수 없는 값이나 없는 설정은 저장하지 않는다', () => {
    const f = feature();
    setFeatureOption(f, 'format', 'unknown');
    setFeatureOption(f, 'graduated', 'yes');
    setFeatureOption(f, 'nope', true);
    expect(saved()['settings:options']).toBeUndefined();
  });

  it('저장된 값이 지금 쓸 수 없으면 기본값 (선택지가 없어졌을 때 등)', () => {
    GM_setValue('settings:options', { 'emoji-command': { format: 'arrow', graduated: 1 } });
    expect(getFeatureOptions(feature())).toEqual({ graduated: false, format: 'result' });
  });

  it('다른 기능의 값은 건드리지 않는다', () => {
    setFeatureOption(feature({ id: 'other' }), 'graduated', true);
    setFeatureOption(feature(), 'graduated', true);
    setFeatureOption(feature(), 'graduated', false);
    expect(saved()['settings:options']).toEqual({ other: { graduated: true } });
  });
});

describe('없앤 기능의 값 지우기', () => {
  it('목록에 없는 기능의 값을 지운다', () => {
    GM_setValue('settings:enabled', { 'emoji-command': false, 'command-palette': false });
    GM_setValue('settings:options', { 'command-list': { a: 1 }, 'emoji-command': { graduated: true } });
    dropRemovedFeatureValues([feature()]);
    expect(saved()).toEqual({
      'settings:enabled': { 'emoji-command': false },
      'settings:options': { 'emoji-command': { graduated: true } },
    });
  });

  it('지울 것이 없으면 저장하지 않는다', () => {
    GM_setValue('settings:enabled', { 'emoji-command': false });
    const fn = vi.fn();
    onSettingsChange(fn, new AbortController().signal);
    dropRemovedFeatureValues([feature()]);
    expect(fn).not.toHaveBeenCalled();
    expect(saved()['settings:options']).toBeUndefined();
  });
});

describe('기본값으로 돌리기', () => {
  beforeEach(() => {
    setFeatureEnabled(feature(), false);
    setFeatureOption(feature(), 'graduated', true);
    setFeatureEnabled(feature({ id: 'other' }), false);
  });

  it('바꾼 값이 있는지', () => {
    expect(hasCustomSettings()).toBe(true);
    expect(hasCustomSettings(feature())).toBe(true);
    expect(hasCustomSettings(feature({ id: 'other' }))).toBe(true);
    expect(hasCustomSettings(feature({ id: 'third' }))).toBe(false);
  });

  it('기능 하나만', () => {
    resetFeatureSettings(feature());
    expect(hasCustomSettings(feature())).toBe(false);
    expect(hasCustomSettings(feature({ id: 'other' }))).toBe(true);
    expect(isFeatureEnabled(feature())).toBe(true);
    expect(getFeatureOptions(feature()).graduated).toBe(false);
  });

  it('모두', () => {
    resetFeatureSettings();
    expect(hasCustomSettings()).toBe(false);
    expect(saved()).toEqual({});
  });

  it('바꾼 것이 없는 기능은 저장하지 않는다', () => {
    const fn = vi.fn();
    onSettingsChange(fn, new AbortController().signal);
    resetFeatureSettings(feature({ id: 'third' }));
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('onSettingsChange', () => {
  it('이 탭과 다른 탭에서 바꾼 것 모두 알리고, abort하면 멈춘다', () => {
    const fn = vi.fn();
    const ac = new AbortController();
    onSettingsChange(fn, ac.signal);

    setFeatureEnabled(feature(), false);
    setFeatureOption(feature(), 'graduated', true);
    emitRemoteChange('settings:enabled', {});
    expect(fn).toHaveBeenCalledTimes(3);

    ac.abort();
    setFeatureEnabled(feature(), false);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('이미 abort된 signal이면 붙이지 않는다', () => {
    const fn = vi.fn();
    onSettingsChange(fn, AbortSignal.abort());
    setFeatureEnabled(feature(), false);
    expect(fn).not.toHaveBeenCalled();
  });
});
