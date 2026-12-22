import { describe, expect, it } from 'vitest';
import { FONT_SCALES, loadFontScale, rootFontSize, saveFontScale, scaleOf, toRem } from '../fontScale';

const KEY = 'git-with-noma:font-scale';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('文字サイズの倍率', () => {
  it.each([
    ['small', 0.875, '14px'],
    ['standard', 1, '16px'],
    ['large', 1.25, '20px'],
    ['xlarge', 1.5, '24px'],
  ] as const)('%s は %f 倍で、<html> は %s', (name, scale, px) => {
    expect(scaleOf(name)).toBe(scale);
    expect(rootFontSize(name)).toBe(px);
  });

  it('図の座標は 16 で 1rem', () => {
    expect(toRem(40)).toBe('2.5rem');
  });
});

describe('文字サイズの保存', () => {
  it('はじめは標準', () => {
    expect(loadFontScale(memoryStorage())).toBe('standard');
  });

  it('保存した段階を読み込む', () => {
    const storage = memoryStorage();
    for (const { name } of FONT_SCALES) {
      saveFontScale(name, storage);
      expect(loadFontScale(storage)).toBe(name);
    }
  });

  it.each(['', '{oops', 'huge', '特大', '1.5', 'null', 'toString', '"large"'])('壊れた値や知らない値（%j）は標準に戻す', (raw) => {
    expect(loadFontScale(memoryStorage({ [KEY]: raw }))).toBe('standard');
  });

  it('話の進み具合とは別のキーに保存する', () => {
    const storage = memoryStorage({ 'git-with-noma:progress': '{"lastCleared":"1-3"}' });
    saveFontScale('large', storage);
    expect(storage.getItem('git-with-noma:progress')).toBe('{"lastCleared":"1-3"}');
    storage.removeItem('git-with-noma:progress');
    expect(loadFontScale(storage)).toBe('large');
  });

  it('localStorage が使えなくても例外を出さない', () => {
    const broken = memoryStorage();
    broken.getItem = broken.setItem = () => {
      throw new Error('denied');
    };
    expect(() => saveFontScale('large', broken)).not.toThrow();
    expect(loadFontScale(broken)).toBe('standard');
  });
});
