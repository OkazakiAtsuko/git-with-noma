/**
 * 立ち絵の大きさと、話し手の見せ方の定数。画面に依存しない。
 */
import { CHARACTER_IMAGES, boxHeight, boxWidth } from '../episodes/characters';

/** 立ち絵の高さの上限（px） */
export const MAX_HEIGHT = 240;
/** 立ち絵を枠の幅の何割までに収めるか（隣の枠との間をあける） */
export const FRAME_FILL = 0.9;
/** 話しているキャラを上げる量（px） */
export const SPEAK_LIFT = 12;
/** 話していないキャラの暗さ（真っ黒にはしない） */
export const DIM_FILTER = 'brightness(0.5)';
/** 話し手が切り替わるときのアニメーション */
export const TRANSITION = '0.2s ease-out';

const characters = Object.values(CHARACTER_IMAGES);
/** 一番横に広いキャラと、一番背の高いキャラ（全員を同じ倍率で縮小し、大きさの違いを残す） */
const WIDEST = Math.max(...characters.map(boxWidth));
const TALLEST = Math.max(...characters.map(boxHeight));

/**
 * 画像のピクセルを画面の px にする倍率。全員に同じ倍率を使い、縦横比は変えない。
 * 一番横に広いキャラが枠の幅に、一番背の高いキャラが MAX_HEIGHT と立ち絵エリアの高さに収まる大きさ
 */
export function castScale(frameWidth: number, areaHeight: number): number {
  const byWidth = (frameWidth * FRAME_FILL) / WIDEST;
  const byHeight = Math.min(MAX_HEIGHT, Math.max(0, areaHeight - SPEAK_LIFT)) / TALLEST;
  return Math.max(0, Math.min(byWidth, byHeight));
}
