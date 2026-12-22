/**
 * 文字サイズの段階。画面に依存しない。
 * localStorage には段階の名前だけを、話の進み具合とは別のキーで保存する（進み具合を消しても残る）。
 */
const KEY = 'git-with-noma:font-scale';

/** 小さい順。メニューもこの順に並べる */
export const FONT_SCALES = [
  { name: 'small', label: '小', scale: 0.875 },
  { name: 'standard', label: '標準', scale: 1 },
  { name: 'large', label: '大', scale: 1.25 },
  { name: 'xlarge', label: '特大', scale: 1.5 },
] as const;

export type FontScale = (typeof FONT_SCALES)[number]['name'];

export const DEFAULT_FONT_SCALE: FontScale = 'standard';

/** 標準のときの <html> の font-size（px） */
const BASE_PX = 16;

const find = (name: FontScale) => FONT_SCALES.find((s) => s.name === name)!;

export const scaleOf = (name: FontScale): number => find(name).scale;

export const labelOf = (name: FontScale): string => find(name).label;

/** <html> に付ける font-size。CSS の rem がこの値を基準にする */
export const rootFontSize = (name: FontScale): string => `${BASE_PX * scaleOf(name)}px`;

/** 図の座標（標準のときの px）を、文字サイズに合わせて伸び縮みする長さにする */
export const toRem = (px: number): string => `${px / BASE_PX}rem`;

/** 保存した段階を返す。保存がない・壊れている・知らない値なら標準 */
export function loadFontScale(storage?: Storage): FontScale {
  try {
    const raw = (storage ?? localStorage).getItem(KEY);
    return FONT_SCALES.find((s) => s.name === raw)?.name ?? DEFAULT_FONT_SCALE;
  } catch {
    return DEFAULT_FONT_SCALE;
  }
}

/** 段階を保存する。保存できない環境でも、その場の表示は変えられるように例外は出さない */
export function saveFontScale(name: FontScale, storage?: Storage): void {
  try {
    (storage ?? localStorage).setItem(KEY, name);
  } catch {
    // 次に開いたときに標準へ戻るだけなので、何もしない
  }
}
