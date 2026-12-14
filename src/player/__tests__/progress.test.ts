import { describe, expect, it } from 'vitest';
import { loadLastCleared, saveCleared } from '../progress';

const order = ['1-3', '1-5', '2-2', '2-6'];

function memoryStorage(): Storage {
  const data = new Map<string, string>();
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

describe('進み具合の保存', () => {
  it('はじめは null', () => {
    expect(loadLastCleared(order, memoryStorage())).toBeNull();
  });

  it('クリアした最後の話の id だけを保存する', () => {
    const storage = memoryStorage();
    saveCleared('1-5', order, storage);
    expect(loadLastCleared(order, storage)).toBe('1-5');
    expect(storage.length).toBe(1);
  });

  it('前の話を遊び直しても、進んだところは戻らない', () => {
    const storage = memoryStorage();
    saveCleared('2-2', order, storage);
    expect(saveCleared('1-3', order, storage)).toBe('2-2');
    expect(loadLastCleared(order, storage)).toBe('2-2');
  });

  it('壊れた値や、知らない話の id は無視する', () => {
    const storage = memoryStorage();
    storage.setItem('git-with-noma:progress', '{oops');
    expect(loadLastCleared(order, storage)).toBeNull();
    storage.setItem('git-with-noma:progress', JSON.stringify({ lastCleared: '9-9' }));
    expect(loadLastCleared(order, storage)).toBeNull();
  });
});
