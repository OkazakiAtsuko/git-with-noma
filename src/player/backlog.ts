/**
 * バックログ（これまでの台詞の読み返し）の中身を作る。画面（React）に依存しない純粋な関数。
 * ログは保存せず、話データと現在位置だけから毎回計算する。
 */
import type { Episode } from '../episodes';
import { findMiniwork } from './playback';
import type { PlayerState } from './playback';

export type BacklogPosition = Pick<PlayerState, 'sceneIndex' | 'lineIndex'>;

export type BacklogEntry =
  /** 台詞。地の文は speaker が null */
  | { kind: 'line'; speaker: string | null; text: string }
  /** ミニワークの開始と終了の区切り */
  | { kind: 'divider'; text: string };

/** 話のはじめから現在位置まで（表示中の行を含む）の台詞と区切りを、古い順に返す */
export function buildBacklog(episode: Episode, position: BacklogPosition): BacklogEntry[] {
  return episode.scenes.slice(0, position.sceneIndex + 1).flatMap((scene, i): BacklogEntry[] => {
    const isCurrent = i === position.sceneIndex;
    if (scene.type === 'dialogue') {
      const shown = isCurrent ? scene.lines.slice(0, position.lineIndex + 1) : scene.lines;
      return shown.map(({ speaker, text }) => ({
        kind: 'line',
        speaker: speaker === '地の文' ? null : speaker,
        text,
      }));
    }
    if (scene.type === 'miniwork') {
      const start: BacklogEntry = {
        kind: 'divider',
        text: `── ミニワーク：${findMiniwork(episode, scene.id).prompt} ──`,
      };
      return isCurrent ? [start] : [start, { kind: 'divider', text: '── ミニワーク おわり ──' }];
    }
    return [];
  });
}
