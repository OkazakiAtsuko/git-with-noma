export type DiffLine = {
  type: 'same' | 'added' | 'removed'; // 変わらない／増えた／減った
  text: string;
};

/**
 * 行の配列どうしの差分。両方に同じ順で出てくる行（最長共通部分列）を「変わらない」とし、
 * 残りを「減った」「増えた」にする。書き換えた行は、本物の git と同じく「減った → 増えた」の順に並ぶ。
 * 数行のファイル向けの簡易版で、離れた変更を区切る処理（@@ の塊）はしない。
 */
export function diffLines(before: string[], after: string[]): DiffLine[] {
  // common[i][j]：before の i 行目以降と after の j 行目以降で、共通にできる行数の最大
  const common = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      common[i][j] =
        before[i] === after[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      result.push({ type: 'same', text: before[i] });
      i += 1;
      j += 1;
    } else if (j === after.length || (i < before.length && common[i + 1][j] >= common[i][j + 1])) {
      result.push({ type: 'removed', text: before[i] });
      i += 1;
    } else {
      result.push({ type: 'added', text: after[j] });
      j += 1;
    }
  }
  return result;
}
