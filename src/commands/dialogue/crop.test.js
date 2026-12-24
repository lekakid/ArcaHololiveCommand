import { describe, expect, it, vi } from 'vitest';
import { initialCrop, moveCrop, resizeCrop } from './crop.js';

// 창이 키 안내에 쓰는 패키지는 Node에서 불러오지 못하고 계산 함수에는 필요 없다
vi.mock('arca-command-client', () => ({ renderKeyHint: () => {} }));

describe('initialCrop', () => {
  it('가로로 길면 가운데', () => {
    expect(initialCrop(1200, 500)).toEqual({ x: 350, y: 0, side: 500 });
  });

  it('세로로 길면 맨 위', () => {
    expect(initialCrop(500, 1100)).toEqual({ x: 0, y: 0, side: 500 });
  });

  it('정사각형이면 전체', () => {
    expect(initialCrop(400, 400)).toEqual({ x: 0, y: 0, side: 400 });
  });
});

describe('moveCrop', () => {
  const crop = { x: 100, y: 100, side: 200 };

  it('옮긴다', () => {
    expect(moveCrop(crop, 30, -40, 1000, 800)).toEqual({ x: 130, y: 60, side: 200 });
  });

  it('사진 밖으로 나가지 않는다', () => {
    expect(moveCrop(crop, -500, -500, 1000, 800)).toEqual({ x: 0, y: 0, side: 200 });
    expect(moveCrop(crop, 5000, 5000, 1000, 800)).toEqual({ x: 800, y: 600, side: 200 });
  });
});

describe('resizeCrop', () => {
  it('중심을 둔 채 크기를 바꾼다', () => {
    expect(resizeCrop({ x: 200, y: 300, side: 400 }, 200, 1000, 1200)).toEqual({ x: 300, y: 400, side: 200 });
    expect(resizeCrop({ x: 300, y: 400, side: 200 }, 400, 1000, 1200)).toEqual({ x: 200, y: 300, side: 400 });
  });

  it('짧은 변의 1/6에서 짧은 변까지', () => {
    expect(resizeCrop({ x: 0, y: 0, side: 600 }, 1, 600, 1200).side).toBe(100);
    expect(resizeCrop({ x: 0, y: 0, side: 100 }, 5000, 1200, 600).side).toBe(600);
  });

  it('커지면서 밖으로 나가면 안으로 밀어 넣는다', () => {
    expect(resizeCrop({ x: 0, y: 0, side: 200 }, 400, 600, 1200)).toEqual({ x: 0, y: 0, side: 400 });
    expect(resizeCrop({ x: 400, y: 1000, side: 200 }, 400, 600, 1200)).toEqual({ x: 200, y: 800, side: 400 });
  });
});
