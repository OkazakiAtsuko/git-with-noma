/** 行のそばに出すポップアップの置き場所の計算。画面に依存しない（単位は px） */

/** 行とポップアップのすき間 */
export const POPUP_GAP = 8;
/** 画面の端とのすき間 */
export const POPUP_MARGIN = 8;

type Row = { left: number; right: number; top: number; bottom: number };
type Size = { width: number; height: number };

const clamp = (value: number, max: number) => Math.max(POPUP_MARGIN, Math.min(value, max));

/** 行の右に、幅 width のポップアップが入るか */
export const fitsRight = (row: Row, width: number, view: Size): boolean =>
  row.right + POPUP_GAP + width + POPUP_MARGIN <= view.width;

/** 行の右。上端を行にそろえ、画面の下にはみ出すぶんだけ上にずらす */
export const placeRight = (row: Row, popup: Size, view: Size) => ({
  left: row.right + POPUP_GAP,
  top: clamp(row.top, view.height - POPUP_MARGIN - popup.height),
});

/** 行の下。下に入らなければ、行の上（どちらにも入らなければ、広いほうに出して画面の中に収める） */
export function placeBelow(row: Row, popup: Size, view: Size) {
  const below = view.height - POPUP_MARGIN - (row.bottom + POPUP_GAP);
  const above = row.top - POPUP_GAP - POPUP_MARGIN;
  const goBelow = popup.height <= below || below >= above;
  const top = goBelow ? row.bottom + POPUP_GAP : row.top - POPUP_GAP - popup.height;
  return {
    left: clamp(row.left, view.width - POPUP_MARGIN - popup.width),
    top: clamp(top, view.height - POPUP_MARGIN - popup.height),
  };
}
