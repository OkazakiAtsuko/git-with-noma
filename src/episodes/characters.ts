/**
 * キャラクター名と立ち絵の画像ファイルの対応表。
 * 画像は public/character/ にある 1200×1200 の透過 PNG。キャラの周りに透明な余白があるので、
 * キャラが描かれている範囲（box、画像のピクセル）を持たせ、表示ではこの範囲だけを切り取る。
 * box の下端（bottom）が足元になる。
 *
 * 表情の差分はまだない（通常の表情だけ）。
 */
export type CharacterImage = {
  /** public/ からのパス */
  file: string;
  /** 画像全体の大きさ */
  width: number;
  height: number;
  /** キャラが描かれている範囲（透明でないピクセルの外枠） */
  box: { left: number; top: number; right: number; bottom: number };
};

export const CHARACTER_IMAGES = {
  野間: { file: 'character/noma.png', width: 1200, height: 1200, box: { left: 333, top: 334, right: 770, bottom: 924 } },
  土井: { file: 'character/doi.png', width: 1200, height: 1200, box: { left: 428, top: 318, right: 883, bottom: 926 } },
  上司: { file: 'character/joshi.png', width: 1200, height: 1200, box: { left: 437, top: 305, right: 877, bottom: 972 } },
  茂木: { file: 'character/mogi.png', width: 1200, height: 1200, box: { left: 390, top: 351, right: 832, bottom: 921 } },
  // 以下は、まだ話し手としては使わないキャラ（台本に登場したら話し手の型に足す）
  営業: { file: 'character/eigyo.png', width: 1200, height: 1200, box: { left: 388, top: 148, right: 777, bottom: 1018 } },
  経理: { file: 'character/keiri.png', width: 1200, height: 1200, box: { left: 391, top: 189, right: 811, bottom: 1037 } },
  社長: { file: 'character/shacho.png', width: 1200, height: 1200, box: { left: 375, top: 235, right: 777, bottom: 976 } },
  現場: { file: 'character/genba.png', width: 1200, height: 1200, box: { left: 305, top: 297, right: 857, bottom: 891 } },
} as const satisfies Record<string, CharacterImage>;

export type CharacterName = keyof typeof CHARACTER_IMAGES;

export function characterImage(name: string): CharacterImage | undefined {
  return (CHARACTER_IMAGES as Record<string, CharacterImage>)[name];
}

export const boxWidth = (c: CharacterImage) => c.box.right - c.box.left + 1;
export const boxHeight = (c: CharacterImage) => c.box.bottom - c.box.top + 1;
