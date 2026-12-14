/**
 * 進み具合の保存。localStorage に「クリアした最後の話の id」だけを保存する。
 */
const KEY = 'git-with-noma:progress';

type Stored = { lastCleared: string };

/** 話の id の並び（話の順）を受け取り、クリアした最後の話の id を返す。なければ null */
export function loadLastCleared(order: string[], storage: Storage = localStorage): string | null {
  try {
    const raw = storage.getItem(KEY);
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<Stored>;
    return typeof value.lastCleared === 'string' && order.includes(value.lastCleared) ? value.lastCleared : null;
  } catch {
    return null;
  }
}

/** 話をクリアしたことを保存する。すでにそれより先までクリアしていれば変えない */
export function saveCleared(id: string, order: string[], storage: Storage = localStorage): string {
  const last = loadLastCleared(order, storage);
  const next = last !== null && order.indexOf(last) > order.indexOf(id) ? last : id;
  storage.setItem(KEY, JSON.stringify({ lastCleared: next } satisfies Stored));
  return next;
}
