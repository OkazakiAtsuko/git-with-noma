import { describe, expect, it } from 'vitest';
import { episodes } from '../../episodes';
import type { Episode } from '../../episodes';
import { buildBacklog } from '../backlog';
import { advance, currentScene, startEpisode } from '../playback';

const byId = (id: string): Episode => episodes.find((e) => e.id === id)!;
const texts = (episode: Episode, sceneIndex: number, lineIndex = 0) =>
  buildBacklog(episode, { sceneIndex, lineIndex }).map((e) => e.text);

describe('buildBacklog', () => {
  const ep = byId('1-3');
  const firstWork = ep.scenes.findIndex((s) => s.type === 'miniwork');

  it('表示中の行までを古い順に返し、先のセリフは含まない', () => {
    const scene = ep.scenes[0];
    if (scene.type !== 'dialogue') throw new Error('最初の場面が台詞ではありません');
    expect(texts(ep, 0, 0)).toEqual([scene.lines[0].text]);
    expect(texts(ep, 0, 2)).toEqual(scene.lines.slice(0, 3).map((l) => l.text));
  });

  it('地の文は話者なしになり、ほかは話者名が付く', () => {
    const log = buildBacklog(ep, { sceneIndex: 0, lineIndex: 4 });
    expect(log[0]).toMatchObject({ kind: 'line', speaker: '土井' });
    expect(log[4]).toEqual({ kind: 'line', speaker: null, text: 'フォルダの中には、こんなファイルがあります。' });
  });

  it('ミニワークの開始と終了に区切り行が入る', () => {
    const start = '── ミニワーク：『打刻画面』だけを箱に入れよう ──';
    const end = '── ミニワーク おわり ──';
    // 解いているあいだは開始だけ。次の場面へ進むと終了も入る
    expect(texts(ep, firstWork).at(-1)).toBe(start);
    expect(texts(ep, firstWork)).not.toContain(end);
    expect(texts(ep, firstWork + 2).slice(-5)).toEqual([
      start,
      end,
      '── ミニワーク：すべてのファイルを箱に入れよう ──',
      end,
      'できたっす！',
    ]);
  });

  it('途中の位置から作っても、最初から進めたときと同じ内容になる', () => {
    const episode = byId('0-1');
    const seen: string[] = [];
    let s = startEpisode(episode, 1);
    while (!s.done) {
      const scene = currentScene(s);
      if (scene?.type === 'dialogue') seen.push(scene.lines[s.lineIndex].text);
      expect(texts(episode, s.sceneIndex, s.lineIndex)).toEqual(seen);
      s = advance(s);
    }
    expect(seen.length).toBeGreaterThan(10);
  });
});
