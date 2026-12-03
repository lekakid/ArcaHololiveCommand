import { describe, it, expect } from 'vitest';
import { sanitizePresets } from './presets.js';

describe('sanitizePresets', () => {
  it('이름이 있는 항목만 남기고 앞뒤 공백을 지운다', () => {
    expect(
      sanitizePresets([
        { name: ' 나레이션 ', emoji: '📢', aliases: ['해설', '', 3] },
        { name: '', emoji: '❓' },
        null,
        { name: '스태프' },
      ]),
    ).toEqual([
      { name: '나레이션', emoji: '📢', aliases: ['해설'] },
      { name: '스태프', emoji: '', aliases: [] },
    ]);
  });

  it('이름이 같으면 앞의 것만 쓴다', () => {
    expect(sanitizePresets([{ name: '채팅', emoji: '💬' }, { name: '채팅', emoji: '🗨️' }])).toEqual([{ name: '채팅', emoji: '💬', aliases: [] }]);
  });

  it('배열이 아니면 던진다', () => {
    expect(() => sanitizePresets({})).toThrow();
  });
});
