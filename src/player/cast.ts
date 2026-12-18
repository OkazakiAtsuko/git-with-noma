/**
 * 立ち絵の cast（誰をどの枠に立たせるか）と、話し手の枠を決める。画面に依存しない。
 */
import type { Cast, Episode, Speaker } from '../episodes';
import { characterImage } from '../episodes/characters';

export const EMPTY_CAST: Cast = [null, null, null, null];

/**
 * その場面での cast。cast を指定しない場面は、前の場面の cast を引き継ぐ。
 * それより前に指定がなければ、誰も立たせない
 */
export function castAt(episode: Episode, sceneIndex: number): Cast {
  const last = Math.min(sceneIndex, episode.scenes.length - 1);
  for (let i = last; i >= 0; i--) {
    const scene = episode.scenes[i];
    if (scene.type === 'dialogue' && scene.cast) return scene.cast;
  }
  return EMPTY_CAST;
}

export type SpeakerSlot = {
  /** 話しているキャラの枠（0〜3）。話し手がいない・立っていないときは null */
  slot: number | null;
  /** 話し手が cast にいない（地の文と、立ち絵がない話し手（現場担当）を除く）。画面では立たせずに台詞だけ出し、警告する */
  missing: boolean;
};

/** 話し手が立っている枠。話し手がいない場面（地の文、ミニワークなど）は null を渡す */
export function speakerSlot(cast: Cast, speaker: Speaker | null): SpeakerSlot {
  if (speaker === null || speaker === '地の文' || !characterImage(speaker)) return { slot: null, missing: false };
  const slot = cast.indexOf(speaker);
  return slot < 0 ? { slot: null, missing: true } : { slot, missing: false };
}
